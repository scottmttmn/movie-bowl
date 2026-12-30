import { beforeEach, describe, expect, it, vi } from "vitest";

const tmdbMetadataMock = vi.fn();
vi.mock("../_lib/tmdbFilterMetadata.js", () => ({ fetchTmdbFilterMetadata: (...args) => tmdbMetadataMock(...args) }));
vi.mock("../_lib/tmdb.js", () => ({ tmdbFetch: vi.fn() }));
const warmMock = vi.hoisted(() => vi.fn());
vi.mock("../_lib/warmFilterMetadata.js", () => ({ default: warmMock }));

import { callMcpTool } from "../_lib/mcpTools.js";
import { normalizeTimeZone } from "../_lib/mcpDraw.js";
import { parseLiveDraw, verifyAnnouncedReveal } from "../../src/utils/liveDraw.js";

const HOME = { id: "bowl-home", name: "Date Night", kind: "movies" };
const CHORES = { id: "bowl-chores", name: "Chores", kind: "anything" };

const slip = (id, addedBy, extra = {}) => ({
  id, bowl_id: HOME.id, tmdb_id: Number(id.replace(/\D/g, "")) || 1, title: `Movie ${id}`, release_date: "1999-01-01",
  runtime: 120, genres: ["Drama"], added_by: addedBy, drawn_at: null, ...extra,
});
const cacheRow = (tmdbId, certification, providers = []) => ({
  tmdb_id: tmdbId, certification, fetched_at: new Date().toISOString(), region: "US",
  providers, provider_availability: { subscription: providers.map((name) => ({ name })) },
});

// The database as the person's token sees it. Draw RPCs are recorded and
// answered from state; everything else is a plain read.
function fakeClient(state) {
  const rpcCalls = [];
  const sends = [];
  const auth = [];
  return {
    rpcCalls,
    sends,
    auth,
    realtime: { setAuth: vi.fn(async (token) => { auth.push(token); }) },
    channel: vi.fn((topic, options) => ({
      httpSend: vi.fn(async (event, payload) => {
        if (state.sendError) throw state.sendError;
        sends.push({ topic, private: options?.config?.private, event, payload });
        return { success: true };
      }),
    })),
    removeChannel: vi.fn(),
    rpc: vi.fn(async (name, args) => {
      rpcCalls.push([name, args]);
      switch (name) {
        case "get_my_bowl_context": return { data: { default_bowl_id: HOME.id, bowls: [HOME, CHORES] }, error: null };
        case "get_bowl_profile_directory": return { data: [{ user_id: "robin", display_name: "Robin" }], error: null };
        case "get_bowl_filter_metadata": return { data: state.cache || [], error: null };
        case "draw_bowl_movie": return state.drawError ? { data: null, error: state.drawError } : { data: null, error: null };
        case "draw_bowl_movie_by_rotation": return { data: [{
          bowl_movie_id: state.rotationPick, turn_bucket_key: state.rotationTurn || null, rotation_queue: state.rotationQueue || null,
        }], error: null };
        default: return { data: null, error: { code: "42883" } };
      }
    }),
    from(table) {
      const filters = {};
      const result = () => {
        if (table === "bowls") return { data: { draw_method: state.drawMethod || "person_first" }, error: null };
        if (table === "profiles") return { data: state.profile || {}, error: null };
        if (table === "user_owned_movies") return { data: (state.owned || []).map((tmdb_id) => ({ tmdb_id })), error: null };
        return { data: (state.slips || []).filter((row) => row.bowl_id === filters.bowl_id), error: null };
      };
      const builder = {
        select() { return builder; },
        eq(column, value) { filters[column] = value; return builder; },
        is() { return builder; },
        maybeSingle: async () => result(),
        then(resolve) { resolve(result()); },
      };
      return builder;
    },
  };
}

const draw = (state, args = {}, randomFn = () => 0) => {
  const client = fakeClient(state);
  return callMcpTool("draw_from_bowl", args, { client, userId: "me", accessToken: "t", randomFn })
    .then((result) => ({ result, client }));
};
const drawnId = (client) => client.rpcCalls.find(([name]) => name.startsWith("draw_bowl_movie"))?.[1];

describe("draw_from_bowl", () => {
  beforeEach(() => {
    tmdbMetadataMock.mockReset();
    tmdbMetadataMock.mockResolvedValue({ details: null, certification: null, providers: [], availability: {} });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("draws person-first through draw_bowl_movie and says what came out and who added it", async () => {
    const state = { slips: [slip("m1", "robin", { note: "Pacino" }), slip("m2", "me")], cache: [cacheRow(1, "R"), cacheRow(2, "PG")] };
    const { result, client } = await draw(state, { time_zone: "America/Chicago" });
    expect(drawnId(client)).toEqual({ p_bowl_movie_id: "m1", p_watched_timezone: "America/Chicago" });
    expect(result.content[0].text).toBe("Drew Movie m1 (1999) from Date Night, added by Robin. Runs 2h. Why it's in the bowl: Pacino "
      + "If you don't watch it, return it to the bowl from Movie Bowl within two hours.");
    expect(result.structuredContent).toMatchObject({ drawn: true, method: "person_first", added_by: "Robin" });
  });

  it("keeps person-first odds per person, not per title", async () => {
    // Robin has three titles and the drawer one; the person stage picks
    // between two people, so a draw landing in the upper half is the drawer.
    const state = { slips: [slip("m1", "robin"), slip("m2", "robin"), slip("m3", "robin"), slip("m4", "me")] };
    const { client } = await draw(state, {}, () => 0.99);
    expect(drawnId(client).p_bowl_movie_id).toBe("m4");
  });

  it("brings a quiet bowl up to date before drawing from it", async () => {
    const old = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    const state = {
      slips: [slip("m51", "robin"), slip("m52", "robin")],
      cache: [{ ...cacheRow(51, "G"), fetched_at: old }, { ...cacheRow(52, "R"), fetched_at: old }],
      profile: { default_draw_settings: { selectedRatings: ["G"] } },
    };
    // Ids of their own, because the draw remembers ratings between draws. The month-old answers have the ratings the wrong way round.
    warmMock.mockImplementationOnce(async () => { state.cache = [cacheRow(51, "R"), cacheRow(52, "G")]; });
    const { client } = await draw(state);
    expect(warmMock).toHaveBeenCalledTimes(1);
    expect(warmMock.mock.calls[0][0]).toMatchObject({ body: { bowlId: HOME.id }, headers: { authorization: "Bearer t" } });
    expect(drawnId(client).p_bowl_movie_id).toBe("m52");
  });

  it("applies the account's saved filters", async () => {
    const state = {
      slips: [slip("m1", "robin", { genres: ["Horror"] }), slip("m2", "robin", { genres: ["Comedy"] })],
      profile: { default_draw_settings: { skippedGenres: ["Horror"] } },
    };
    const { client } = await draw(state);
    expect(drawnId(client).p_bowl_movie_id).toBe("m2");
  });

  it("reads ratings from the bowl's cache and asks TMDB only for what it lacks", async () => {
    tmdbMetadataMock.mockResolvedValue({ details: { release_dates: { results: [{ iso_3166_1: "US", release_dates: [{ certification: "G" }] }] } }, providers: [] });
    const state = {
      slips: [slip("m1", "robin"), slip("m2", "robin"), slip("m3", "robin")],
      cache: [cacheRow(1, "R"), cacheRow(2, "R")],
      profile: { default_draw_settings: { selectedRatings: ["G", "PG"], includeUnknownRatings: false } },
    };
    const { client } = await draw(state);
    expect(drawnId(client).p_bowl_movie_id).toBe("m3");
    expect(tmdbMetadataMock).toHaveBeenCalledTimes(1);
    expect(tmdbMetadataMock).toHaveBeenCalledWith(3);
  });

  it("passes on a filter's own message when it empties the pool, and draws nothing", async () => {
    const state = { slips: [slip("m1", "robin", { genres: ["Horror"] })], profile: { default_draw_settings: { selectedGenres: ["Comedy"] } } };
    const { result, client } = await draw(state);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toMatch(/genre filter/);
    expect(drawnId(client)).toBeUndefined();
  });

  it("narrows to the person's services, counting what they marked I have it", async () => {
    const state = {
      slips: [slip("m1", "robin"), slip("m2", "robin")],
      cache: [cacheRow(1, "R", ["Netflix"]), cacheRow(2, "R", [])],
      owned: [2],
      profile: { streaming_services: ["I have it"], default_draw_settings: { prioritizeStreaming: true } },
    };
    const { result, client } = await draw(state);
    expect(drawnId(client).p_bowl_movie_id).toBe("m2");
    expect(result.structuredContent.on_your_services).toEqual(["I have it"]);
  });

  it("lets the database choose a rotation bowl's turn from the resolved pool", async () => {
    const state = { drawMethod: "rotation", slips: [slip("m1", "robin"), slip("m2", "me")], rotationPick: "m2" };
    const { result, client } = await draw(state, { time_zone: "Not/AZone" });
    expect(drawnId(client)).toEqual({ p_bowl_id: HOME.id, p_candidate_movie_ids: ["m1", "m2"], p_watched_timezone: "UTC" });
    expect(result.structuredContent).toMatchObject({ title: "Movie m2", added_by: "you", method: "rotation" });
  });

  it("leaves friends' one-night copies out", async () => {
    const state = { slips: [slip("m1", "robin", { mix_guest_id: "guest" }), slip("m2", "robin")] };
    const { client } = await draw(state);
    expect(drawnId(client).p_bowl_movie_id).toBe("m2");
  });

  it("draws an anything bowl's slips with no filters and no metadata reads", async () => {
    const state = { slips: [{ id: "c1", bowl_id: CHORES.id, tmdb_id: null, title: "Mow", added_by: "me" }] };
    const { result, client } = await draw(state, { bowl: "Chores" });
    expect(drawnId(client).p_bowl_movie_id).toBe("c1");
    expect(client.rpcCalls.map(([name]) => name)).not.toContain("get_bowl_filter_metadata");
    expect(result.content[0].text).not.toMatch(/return it/);
  });

  it("says so when the bowl is empty", async () => {
    const { result, client } = await draw({ slips: [] });
    expect(result.content[0].text).toBe("Date Night is empty, so there's nothing to draw.");
    expect(drawnId(client)).toBeUndefined();
  });

  it("refuses for someone the bowl does not let draw", async () => {
    const { result } = await draw({ slips: [slip("m1", "robin")], drawError: { code: "42501", message: "permission denied" } });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toBe("You don't have permission to draw in this bowl.");
  });

  it("falls back to UTC for a time zone it cannot read", () => {
    expect(normalizeTimeZone("America/Chicago")).toBe("America/Chicago");
    expect(normalizeTimeZone("")).toBe("UTC");
    expect(normalizeTimeZone("Mars/Base")).toBe("UTC");
  });
});

describe("draw_from_bowl on the bowl's other screens", () => {
  beforeEach(() => {
    tmdbMetadataMock.mockReset();
    tmdbMetadataMock.mockResolvedValue({ details: null, certification: null, providers: [], availability: {} });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("announces the draw on the bowl's private live channel with the person's token, as a phone would", async () => {
    const state = { slips: [slip("m1", "robin"), slip("m2", "me")] };
    const { client } = await draw(state);
    expect(client.auth).toEqual(["t"]);
    expect(client.sends).toHaveLength(1);
    const [{ topic, private: isPrivate, event, payload }] = client.sends;
    expect({ topic, isPrivate, event }).toEqual({ topic: "bowl-live:bowl-home", isPrivate: true, event: "draw" });

    // What a television accepts: the same parser and check it runs.
    const announced = parseLiveDraw(payload);
    expect(announced).toMatchObject({ bowlMovieId: "m1", title: "Movie m1", methodId: "person_first" });
    expect(announced.preview).toMatchObject({ stage: "people", total: 2 });
    expect(announced.preview.people.map((person) => person.label).sort()).toEqual(["Member ME", "Robin"]);
    expect(announced.reveal.person.chosenLabel).toBe("Robin");
    expect(verifyAnnouncedReveal(announced.reveal, slip("m1", "robin"))).toEqual(announced.reveal);
    expect(client.removeChannel).toHaveBeenCalledTimes(1);
  });

  it("carries rotation's own line-up from the draw's result", async () => {
    const state = {
      drawMethod: "rotation", rotationPick: "m2", rotationTurn: "user:me",
      rotationQueue: [{ bucket_key: "user:me", never_drawn: true }, { bucket_key: "user:robin", never_drawn: false }],
      slips: [slip("m1", "robin"), slip("m2", "me")],
    };
    const { client } = await draw(state);
    const announced = parseLiveDraw(client.sends[0].payload);
    expect(announced.reveal.person).toMatchObject({ mode: "turn", chosenKey: "user:me" });
    expect(announced.reveal.person.queue.map((entry) => entry.key)).toEqual(["user:me", "user:robin"]);
  });

  it("still answers with the draw when the announcement fails", async () => {
    const state = { slips: [slip("m1", "robin")], sendError: new Error("Realtime down") };
    const { result } = await draw(state);
    expect(result.isError).toBeUndefined();
    expect(result.structuredContent).toMatchObject({ drawn: true, title: "Movie m1" });
    expect(console.error).toHaveBeenCalledWith("[api/mcp] Could not announce the draw", "Realtime down");
  });

  it("announces nothing when the draw is refused", async () => {
    const state = { slips: [slip("m1", "robin")], drawError: { code: "42501", message: "permission denied" } };
    const { result, client } = await draw(state);
    expect(result.isError).toBe(true);
    expect(client.sends).toEqual([]);
  });
});
