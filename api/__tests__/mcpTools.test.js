import { beforeEach, describe, expect, it, vi } from "vitest";

const tmdbFetchMock = vi.fn();
vi.mock("../_lib/tmdb.js", () => ({ tmdbFetch: (...args) => tmdbFetchMock(...args) }));
const warmMock = vi.fn();
vi.mock("../_lib/warmFilterMetadata.js", () => ({ default: (...args) => warmMock(...args) }));

import { MCP_TOOLS, callMcpTool, resolveBowl } from "../_lib/mcpTools.js";

const HOME = { id: "bowl-home", name: "Date Night", kind: "movies", remaining_count: 2, member_count: 2 };
const FAMILY = { id: "bowl-family", name: "Family", kind: "movies", remaining_count: 0, member_count: 4 };
const CHORES = { id: "bowl-chores", name: "Chores", kind: "anything", remaining_count: 1, member_count: 1 };

// A Supabase client fake: rpc answers by name, bowl_movies reads return
// state.slips, and inserts are recorded and answered with state.insertError.
function fakeClient(state) {
  const inserts = [];
  const rpcCalls = [];
  const client = {
    inserts,
    rpcCalls,
    rpc: vi.fn(async (name, args) => {
      rpcCalls.push([name, args]);
      if (name === "get_my_bowl_context") return { data: { default_bowl_id: HOME.id, bowls: state.bowls }, error: null };
      if (name === "get_bowl_profile_directory") return { data: state.profiles || [], error: null };
      if (name === "claim_bowl_starter_pack_movie") return state.claim || { data: [{ id: "claimed" }], error: null };
      return { data: null, error: { code: "42883" } };
    }),
    from(table) {
      expect(table).toBe("bowl_movies");
      const filters = {};
      const builder = {
        select() { return builder; },
        eq(column, value) { filters[column] = value; return builder; },
        is() { return builder; },
        order() { return builder; },
        insert(rows) {
          inserts.push(rows[0]);
          const response = state.insertErrors?.length
            ? { data: null, error: state.insertErrors.shift() }
            : { data: { id: rows[0].id }, error: null };
          return { select: () => ({ single: async () => response }) };
        },
        then(resolve) {
          resolve({ data: (state.slips || []).filter((slip) => slip.bowl_id === filters.bowl_id), error: null });
        },
      };
      return builder;
    },
  };
  return client;
}

const call = (name, args, client) => callMcpTool(name, args, { client, userId: "me", accessToken: "token" });
const text = (result) => result.content[0].text;

describe("connector tools", () => {
  let state;
  beforeEach(() => {
    state = { bowls: [HOME, FAMILY, CHORES], slips: [], profiles: [{ user_id: "robin", display_name: "Robin" }] };
    tmdbFetchMock.mockReset();
    warmMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("describes every tool with an input schema", () => {
    expect(MCP_TOOLS.map((tool) => tool.name)).toEqual(["list_bowls", "search_movies", "add_to_bowl", "draw_from_bowl", "list_bowl"]);
    for (const tool of MCP_TOOLS) expect(tool.inputSchema.type).toBe("object");
  });

  describe("resolveBowl", () => {
    const context = { defaultBowlId: HOME.id, bowls: [HOME, FAMILY, { ...FAMILY, id: "dup" }] };
    it("uses the home bowl when none is named", () => {
      expect(resolveBowl(context, undefined).bowl).toBe(HOME);
    });
    it("matches an id or a name, ignoring case", () => {
      expect(resolveBowl(context, "bowl-home").bowl).toBe(HOME);
      expect(resolveBowl(context, " date night ").bowl).toBe(HOME);
    });
    it("refuses a name two bowls share, or none has", () => {
      expect(resolveBowl(context, "family").error).toMatch(/More than one/);
      expect(resolveBowl(context, "Horror").error).toMatch(/No bowl called "Horror"/);
    });
    it("says so when there is no bowl at all", () => {
      expect(resolveBowl({ defaultBowlId: null, bowls: [] }).error).toMatch(/don't have a bowl/);
    });
  });

  it("lists bowls with the home bowl marked", async () => {
    const result = await call("list_bowls", {}, fakeClient(state));
    expect(text(result)).toContain("Date Night (home): 2 in the bowl");
    expect(result.structuredContent.bowls[2]).toMatchObject({ name: "Chores", kind: "anything", home: false });
  });

  it("searches TMDB and returns ids with years", async () => {
    tmdbFetchMock.mockResolvedValue({ results: [{ id: 603, title: "The Matrix", release_date: "1999-03-31", overview: "Neo" }] });
    const result = await call("search_movies", { query: "the matrix", year: 1999 }, fakeClient(state));
    expect(tmdbFetchMock.mock.calls[0][0]).toContain("query=the%20matrix");
    expect(tmdbFetchMock.mock.calls[0][0]).toContain("primary_release_year=1999");
    expect(text(result)).toBe("603: The Matrix (1999)");
  });

  describe("add_to_bowl", () => {
    beforeEach(() => {
      tmdbFetchMock.mockResolvedValue({
        id: 603, title: "The Matrix", release_date: "1999-03-31", runtime: 136, poster_path: "/m.jpg",
        overview: "Neo", genres: [{ id: 28, name: "Action" }, { id: 878, name: "Science Fiction" }],
      });
    });

    it("adds a TMDB movie to the home bowl as the signed-in person and warms its filters", async () => {
      const client = fakeClient(state);
      const result = await call("add_to_bowl", { tmdb_id: 603, note: "  Keanu  " }, client);
      expect(text(result)).toBe("Added The Matrix (1999) to Date Night.");
      expect(client.inserts[0]).toMatchObject({
        bowl_id: HOME.id, added_by: "me", tmdb_id: 603, title: "The Matrix", runtime: 136,
        genres: ["Action", "Science Fiction"], note: "Keanu", is_pinned: false,
      });
      expect(client.inserts[0]).not.toHaveProperty("cuisine");
      expect(warmMock.mock.calls[0][0]).toMatchObject({ body: { id: 603, bowlId: HOME.id }, headers: { authorization: "Bearer token" } });
    });

    it("names a bowl by name", async () => {
      const client = fakeClient(state);
      await call("add_to_bowl", { tmdb_id: 603, bowl: "family" }, client);
      expect(client.inserts[0].bowl_id).toBe(FAMILY.id);
    });

    it("says who already added a duplicate rather than adding it", async () => {
      state.slips = [{ id: "s1", bowl_id: HOME.id, tmdb_id: 603, title: "The Matrix", added_by: "robin" }];
      const client = fakeClient(state);
      const result = await call("add_to_bowl", { tmdb_id: 603 }, client);
      expect(text(result)).toBe("The Matrix (1999) is already in Date Night; Robin added it.");
      expect(result.structuredContent).toMatchObject({ added: false, reason: "duplicate" });
      expect(client.inserts).toHaveLength(0);
    });

    it("says when the duplicate is the person's own", async () => {
      state.slips = [{ id: "s1", bowl_id: HOME.id, tmdb_id: 603, title: "The Matrix", added_by: "me" }];
      const result = await call("add_to_bowl", { tmdb_id: 603 }, fakeClient(state));
      expect(text(result)).toMatch(/already in Date Night, and it's yours/);
    });

    it("claims a starter-pack copy instead of adding a second one", async () => {
      state.slips = [{ id: "pack", bowl_id: HOME.id, tmdb_id: 603, title: "The Matrix", starter_pack: "nineties" }];
      const client = fakeClient(state);
      const result = await call("add_to_bowl", { tmdb_id: 603, note: "yes" }, client);
      expect(client.rpcCalls).toContainEqual(["claim_bowl_starter_pack_movie", { p_bowl_id: HOME.id, p_tmdb_id: 603, p_note: "yes" }]);
      expect(text(result)).toMatch(/was in the starter pack; now it's yours/);
      expect(client.inserts).toHaveLength(0);
    });

    it("reports a duplicate the database caught in a race", async () => {
      state.insertErrors = [{ code: "23505", message: "already in the bowl" }];
      const result = await call("add_to_bowl", { tmdb_id: 603 }, fakeClient(state));
      expect(result.structuredContent).toMatchObject({ added: false, reason: "duplicate" });
    });

    it("refuses a bowl the database will not let this person add to", async () => {
      state.insertErrors = [{ code: "42501", message: "rls" }];
      const result = await call("add_to_bowl", { tmdb_id: 603 }, fakeClient(state));
      expect(result.isError).toBe(true);
      expect(warmMock).not.toHaveBeenCalled();
    });

    it("refuses a full bowl", async () => {
      state.slips = Array.from({ length: 500 }, (_, index) => ({ id: `s${index}`, bowl_id: HOME.id, tmdb_id: index + 1, added_by: "robin" }));
      const result = await call("add_to_bowl", { tmdb_id: 603 }, fakeClient(state));
      expect(text(result)).toMatch(/is full/);
    });

    it("adds a slip with its tag and link to an anything bowl, and no TMDB id", async () => {
      const client = fakeClient(state);
      const result = await call("add_to_bowl", { title: "Clean the garage", bowl: "Chores", tag: "Outside", link: "example.com/garage" }, client);
      expect(text(result)).toBe("Added Clean the garage to Chores.");
      expect(client.inserts[0]).toMatchObject({ tmdb_id: null, cuisine: "Outside", link: "https://example.com/garage" });
      expect(tmdbFetchMock).not.toHaveBeenCalled();
      expect(warmMock).not.toHaveBeenCalled();
    });

    it("takes the same custom words from the same person as a retry, not a second slip", async () => {
      state.slips = [{ id: "s1", bowl_id: CHORES.id, tmdb_id: null, title: "Clean the Garage", added_by: "me" }];
      const client = fakeClient(state);
      const result = await call("add_to_bowl", { title: "clean the garage ", bowl: "Chores" }, client);
      expect(result.structuredContent).toMatchObject({ added: false, reason: "already_yours" });
      expect(client.inserts).toHaveLength(0);

      state.slips[0].added_by = "robin";
      await call("add_to_bowl", { title: "Clean the garage", bowl: "Chores" }, client);
      expect(client.inserts).toHaveLength(1);
    });

    it("refuses a TMDB movie in an anything bowl", async () => {
      const result = await call("add_to_bowl", { tmdb_id: 603, bowl: "Chores" }, fakeClient(state));
      expect(result.isError).toBe(true);
      expect(text(result)).toMatch(/holds slips, not movies/);
    });

    it("adds a custom title to a movie bowl with a negative id where the column needs one", async () => {
      state.insertErrors = [{ code: "23502", message: 'null value in column "tmdb_id"' }];
      const client = fakeClient(state);
      const result = await call("add_to_bowl", { title: "Something with Adam Sandler" }, client);
      expect(text(result)).toBe("Added Something with Adam Sandler to Date Night.");
      expect(client.inserts).toHaveLength(2);
      expect(client.inserts[1].tmdb_id).toBeLessThan(0);
    });

    it("asks for a movie when given nothing to add", async () => {
      const result = await call("add_to_bowl", {}, fakeClient(state));
      expect(text(result)).toMatch(/search_movies/);
    });

    it("refuses a comment that is too long", async () => {
      const result = await call("add_to_bowl", { tmdb_id: 603, note: "x".repeat(501) }, fakeClient(state));
      expect(result.isError).toBe(true);
    });

    it("answers a failure generically", async () => {
      tmdbFetchMock.mockRejectedValue(new Error("TMDB down"));
      const result = await call("add_to_bowl", { tmdb_id: 603 }, fakeClient(state));
      expect(result.isError).toBe(true);
      expect(text(result)).toMatch(/couldn't do that just now/);
    });
  });

  describe("list_bowl", () => {
    it("names your own slips and the starter pack's, and only counts everyone else's", async () => {
      state.profiles.push({ user_id: "sam", display_name: "Sam" });
      state.slips = [
        { id: "a", bowl_id: HOME.id, tmdb_id: 949, title: "Heat", release_date: "1995-12-15", added_by: "robin", note: "Pacino night", is_pinned: true },
        { id: "b", bowl_id: HOME.id, title: "Alien", release_date: "1979-05-25", added_by: "me", is_pinned: true },
        { id: "c", bowl_id: HOME.id, title: "Jaws", release_date: "1975-06-20", starter_pack: "summer" },
        { id: "d", bowl_id: HOME.id, title: "Grease", release_date: "1978-06-16", added_by: "robin" },
        { id: "e", bowl_id: HOME.id, title: "Clue", release_date: "1985-12-13", added_by: "sam" },
        { id: "f", bowl_id: HOME.id, title: "Big", release_date: "1988-06-03", added_by: null, added_by_name: "Aunt Jo" },
        { id: "g", bowl_id: HOME.id, title: "Tron", release_date: "1982-07-09", added_by: null },
      ];
      const result = await call("list_bowl", {}, fakeClient(state));
      expect(text(result)).toBe("Date Night holds 7.\nAlien (1979), added by you\nJaws (1975), added by the starter pack\n"
        + "Hidden until drawn: 2 from Robin, 1 from Sam, 1 from Aunt Jo, 1 from someone.");
      expect(result.structuredContent).toEqual({
        bowl: "Date Night",
        total: 7,
        slips: [
          { title: "Alien", year: 1979, added_by: "you", favorite: true },
          { title: "Jaws", year: 1975, added_by: "the starter pack", favorite: false },
        ],
        others: [
          { name: "Robin", slips: 2 }, { name: "Sam", slips: 1 }, { name: "Aunt Jo", slips: 1 }, { name: "someone", slips: 1 },
        ],
      });
      // Nothing anywhere in the answer, not only in the fields checked above.
      expect(JSON.stringify(result)).not.toMatch(/Heat|Pacino|949|1995|Grease|Clue|Big|Tron/);
    });

    it("keeps another person's slips in an anything bowl to a count too", async () => {
      state.slips = [{ id: "a", bowl_id: CHORES.id, tmdb_id: null, title: "Mow the lawn", added_by: "robin", cuisine: "Outside", link: "https://example.com" }];
      const result = await call("list_bowl", { bowl: "Chores" }, fakeClient(state));
      expect(text(result)).toBe("Chores holds 1.\nHidden until drawn: 1 from Robin.");
      expect(JSON.stringify(result)).not.toMatch(/Mow|Outside|example/);
    });

    it("leaves the others out when every slip is yours, and says when the bowl is empty", async () => {
      expect(text(await call("list_bowl", {}, fakeClient(state)))).toBe("Date Night is empty.");
      state.slips = [{ id: "b", bowl_id: HOME.id, title: "Alien", release_date: "1979-05-25", added_by: "me" }];
      expect(text(await call("list_bowl", {}, fakeClient(state)))).toBe("Date Night holds 1.\nAlien (1979), added by you");
    });
  });
});
