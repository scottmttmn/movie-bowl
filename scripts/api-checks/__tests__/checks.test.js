import { describe, expect, it } from "vitest";
import {
  checkCloudflare,
  checkFilterMetadata,
  checkGroq,
  checkHuluLink,
  checkHuluListing,
  checkMovieOfTheNight,
  checkResend,
  checkStaging,
  checkTmdb,
  checkWatchmodeRent,
  checkWatchmodeStreaming,
  formatSummary,
  runChecks,
} from "../checks.mjs";

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, options = {}) => {
    calls.push({ url, options });
    const route = routes.find(([match]) => url.includes(match));
    if (!route) throw new Error(`unexpected ${url}`);
    return typeof route[1] === "function" ? route[1](url, options) : route[1].clone();
  };
  return Object.assign(impl, { calls });
}

const modelAnswer = (content) => json(200, { choices: [{ message: { content: JSON.stringify(content) } }] });

const env = {
  TMDB_READ_ACCESS_TOKEN: "tmdb",
  GROQ_API_KEY: "groq",
  CLOUDFLARE_ACCOUNT_ID: "acct",
  CLOUDFLARE_AI_TOKEN: "cf",
  RESEND_API_KEY: "re",
  STAGING_SUPABASE_URL: "https://staging.supabase.co/",
  STAGING_SUPABASE_ANON_KEY: "anon",
  WATCHMODE_API_KEY: "wm",
  MOVIE_OF_THE_NIGHT_API_KEY: "motn",
  FILTER_METADATA_HEALTH_SECRET: "health",
};

const timeout = () => {
  throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
};

const show = (options) => ({ showType: "movie", tmdbId: "movie/661374", title: "Glass Onion", streamingOptions: { us: options } });
const netflix = (extra = {}) => ({ service: { id: "netflix", name: "Netflix" }, type: "subscription", ...extra });

const source = (name, type, webUrl = `https://example.com/${type}`) => ({ name, type, region: "US", web_url: webUrl });

describe("api checks", () => {
  it("fails a check whose variables are missing, naming them", async () => {
    expect(await checkTmdb({})).toEqual({ name: "TMDB search", ok: false, detail: "TMDB_READ_ACCESS_TOKEN is not set" });
    expect((await checkCloudflare({ CLOUDFLARE_ACCOUNT_ID: "a" })).detail).toBe("CLOUDFLARE_AI_TOKEN is not set");
    expect((await checkStaging({})).detail).toBe("STAGING_SUPABASE_URL and STAGING_SUPABASE_ANON_KEY are not set");
  });

  it("passes TMDB on results and reports its error message otherwise", async () => {
    const ok = fakeFetch([["themoviedb", json(200, { results: [{ id: 346648 }] })]]);
    expect(await checkTmdb(env, ok)).toMatchObject({ ok: true, detail: "1 results for Paddington" });
    expect(ok.calls[0].options.headers.Authorization).toBe("Bearer tmdb");

    const expired = fakeFetch([["themoviedb", json(401, { status_message: "Invalid API key" })]]);
    expect(await checkTmdb(env, expired)).toMatchObject({ ok: false, detail: "HTTP 401: Invalid API key" });
  });

  it("asks each model provider on its own, so the fallback cannot hide a failure", async () => {
    const fetchImpl = fakeFetch([
      ["groq.com", json(410, { error: { message: "model decommissioned" } })],
      ["cloudflare.com", modelAnswer({ titles: [{ title: "Paddington 2", year: 2017 }], people: [], genres: [], keywords: [] })],
    ]);
    const groq = await checkGroq(env, fetchImpl);
    expect(groq.ok).toBe(false);
    expect(groq.detail).toMatch(/^HTTP 410: .*decommissioned/);
    expect(fetchImpl.calls.filter((call) => call.url.includes("cloudflare"))).toHaveLength(0);

    expect(await checkCloudflare(env, fetchImpl)).toMatchObject({ ok: true, detail: "@cf/openai/gpt-oss-20b answered: Paddington 2" });
  });

  it("tries a model twice before failing it, keeping the app's own time limit", async () => {
    const empty = fakeFetch([["groq.com", modelAnswer({ titles: [], people: [], genres: [], keywords: [] })]]);
    // What the model said comes along, since that is the only evidence of why.
    expect(await checkGroq(env, empty)).toMatchObject({
      ok: false,
      detail: 'answered with nothing usable: {"titles":[],"people":[],"genres":[],"keywords":[]}',
    });
    expect(empty.calls).toHaveLength(2);
    expect(empty.calls[0].options.signal).toBeInstanceOf(AbortSignal);

    let calls = 0;
    const second = fakeFetch([["groq.com", () => (calls++ ? modelAnswer({ titles: [], people: [], genres: ["Comedy"], keywords: [] }) : json(503, {}))]]);
    expect(await checkGroq(env, second)).toMatchObject({ ok: true, detail: "openai/gpt-oss-120b answered: Comedy" });

    const blank = fakeFetch([["groq.com", json(200, { choices: [{ message: { content: "" } }] })]]);
    expect(await checkGroq(env, blank)).toMatchObject({ ok: false, detail: "answered with nothing usable" });
  });

  it("accepts a sending-only Resend key and needs a verified domain otherwise", async () => {
    const restricted = fakeFetch([["resend.com", json(401, { name: "restricted_api_key", message: "restricted" })]]);
    expect((await checkResend(env, restricted)).ok).toBe(true);

    const verified = fakeFetch([["resend.com", json(200, { data: [{ name: "moviebowl.app", status: "verified" }] })]]);
    expect(await checkResend(env, verified)).toMatchObject({ ok: true, detail: "verified: moviebowl.app" });

    const pending = fakeFetch([["resend.com", json(200, { data: [{ name: "moviebowl.app", status: "pending" }] })]]);
    expect(await checkResend(env, pending)).toMatchObject({ ok: false, detail: "no verified sending domain (moviebowl.app pending)" });

    const invalid = fakeFetch([["resend.com", json(403, { name: "invalid_api_key", message: "API key is invalid" })]]);
    expect(await checkResend(env, invalid)).toMatchObject({ ok: false, detail: "HTTP 403: API key is invalid" });
  });

  it("counts no rows or a refused anonymous read as awake, and a rejected key or gateway error as not", async () => {
    const empty = fakeFetch([["staging.supabase.co", json(200, [])]]);
    expect(await checkStaging(env, empty)).toMatchObject({ ok: true, detail: "answered 200" });
    expect(empty.calls[0].url).toBe("https://staging.supabase.co/rest/v1/bowls?select=id&limit=1");

    const denied = fakeFetch([["staging.supabase.co", json(401, { code: "42501" })]]);
    expect((await checkStaging(env, denied)).ok).toBe(true);

    const badKey = fakeFetch([["staging.supabase.co", json(401, { code: "PGRST301", message: "JWT invalid" })]]);
    expect(await checkStaging(env, badKey)).toMatchObject({ ok: false, detail: "HTTP 401: JWT invalid" });

    const paused = fakeFetch([["staging.supabase.co", new Response("project paused", { status: 540 })]]);
    expect(await checkStaging(env, paused)).toMatchObject({ ok: false });
  });

  it("passes the streaming check only on a Netflix link the app could open", async () => {
    const ok = fakeFetch([["watchmode.com", json(200, [source("Netflix", "sub", "https://www.netflix.com/title/81458416")])]]);
    expect(await checkWatchmodeStreaming(env, ok)).toMatchObject({ ok: true, detail: "Glass Onion on Netflix: https://www.netflix.com/title/81458416" });
    expect(ok.calls[0].url).toContain("/title/movie-661374/sources/");
    expect(ok.calls[0].options.headers["X-API-Key"]).toBe("wm");

    const moved = fakeFetch([["watchmode.com", json(200, [source("Hulu", "sub"), source("Netflix", "sub", "javascript:alert(1)")])]]);
    expect(await checkWatchmodeStreaming(env, moved)).toMatchObject({ ok: false, detail: "no Netflix link for Glass Onion (got Hulu sub)" });

    const reshaped = fakeFetch([["watchmode.com", json(200, { sources: [] })]]);
    expect((await checkWatchmodeStreaming(env, reshaped)).detail).toMatch(/^Invalid Watchmode response/);
  });

  it("passes the rent check on any store's rent link and reports a spent quota", async () => {
    const ok = fakeFetch([["watchmode.com", json(200, [source("Prime Video", "buy"), source("AppleTV", "rent"), source("Amazon", "rent")])]]);
    const rent = await checkWatchmodeRent(env, ok);
    expect(rent.ok).toBe(true);
    expect(rent.detail).toMatch(/^The Shawshank Redemption for rent from /);
    expect(ok.calls[0].url).toContain("/title/movie-278/sources/");

    const buyOnly = fakeFetch([["watchmode.com", json(200, [source("Amazon", "buy")])]]);
    expect(await checkWatchmodeRent(env, buyOnly)).toMatchObject({ ok: false });

    const spent = fakeFetch([["watchmode.com", json(429, { statusMessage: "Over quota" })]]);
    expect(await checkWatchmodeRent(env, spent)).toMatchObject({ ok: false, detail: "HTTP 429: Over quota" });
    expect((await checkWatchmodeRent({})).detail).toBe("WATCHMODE_API_KEY is not set");
  });

  it("passes Movie of the Night on a readable answer, leaving or not", async () => {
    const staying = fakeFetch([["movieofthenight.com", json(200, show([netflix()]))]]);
    expect(await checkMovieOfTheNight(env, staying)).toEqual({
      name: "Movie of the Night departures",
      ok: true,
      detail: "Glass Onion read: nothing leaving",
    });
    expect(staying.calls[0].url).toBe("https://api.movieofthenight.com/v4/shows/movie%2F661374?country=us");
    expect(staying.calls[0].options.headers["X-API-Key"]).toBe("motn");
    expect(staying.calls[0].options.redirect).toBe("error");

    const expiresOn = Math.floor(Date.now() / 1000) + 5 * 86400;
    const leaving = fakeFetch([["movieofthenight.com", json(200, show([netflix({ expiresSoon: true, expiresOn })]))]]);
    expect((await checkMovieOfTheNight(env, leaving)).detail).toMatch(/^Glass Onion read: leaving Netflix \d{4}-\d{2}-\d{2}$/);
    expect((await checkMovieOfTheNight({})).detail).toBe("MOVIE_OF_THE_NIGHT_API_KEY is not set");
  });

  it("fails Movie of the Night on a rejected key, a missing film, a reshaped answer or a timeout", async () => {
    const rejected = fakeFetch([["movieofthenight.com", json(401, { message: "Invalid API key" })]]);
    expect(await checkMovieOfTheNight(env, rejected)).toMatchObject({ ok: false, detail: "HTTP 401: Invalid API key" });

    // The app reads a 404 as nothing leaving; for a film that exists it is a failure.
    const missingFilm = fakeFetch([["movieofthenight.com", json(404, { message: "Not found" })]]);
    expect(await checkMovieOfTheNight(env, missingFilm)).toMatchObject({ ok: false, detail: "HTTP 404: Not found" });

    const reshaped = fakeFetch([["movieofthenight.com", json(200, { showType: "movie", tmdbId: "movie/661374", streamingInfo: {} })]]);
    expect((await checkMovieOfTheNight(env, reshaped)).detail).toMatch(/^Invalid departure response: /);

    const renamed = fakeFetch([["movieofthenight.com", json(200, show([{ ...netflix(), service: { id: "netflix-us", name: "Netflix" } }]))]]);
    expect(await checkMovieOfTheNight(env, renamed)).toMatchObject({ ok: false, detail: "Glass Onion has no Netflix option the app would read" });

    // A Netflix id without the name the app matches is skipped by the app, so
    // a departure on it would never show.
    const expiresOn = Math.floor(Date.now() / 1000) + 86400;
    const unnamed = fakeFetch([["movieofthenight.com", json(200, show([netflix({ service: { id: "netflix" }, expiresSoon: true, expiresOn })]))]]);
    expect(await checkMovieOfTheNight(env, unnamed)).toMatchObject({ ok: false, detail: "Glass Onion has no Netflix option the app would read" });

    const addon = fakeFetch([["movieofthenight.com", json(200, show([netflix({ addon: { id: "x" } })]))]]);
    expect((await checkMovieOfTheNight(env, addon)).ok).toBe(false);

    const slow = fakeFetch([["movieofthenight.com", timeout]]);
    expect(await checkMovieOfTheNight(env, slow)).toMatchObject({ ok: false, detail: "The operation was aborted due to timeout" });
  });

  describe("filter metadata refresh", () => {
    const now = new Date("2026-12-02T13:17:00Z");
    const clean = {
      latest_run: { status: "completed", completed_at: "2026-12-02T08:00:41.5+00:00", failed: 0, remaining_stale: 0 },
      never_fetched: 0,
      stale: 0,
      leases: 0,
      expired_snapshots: { bowl_movies: 0, bowl_draw_events: 0, user_watch_events: 0, solo_draw_removed_copies: 0 },
    };
    const health = (body, status = 200) => fakeFetch([["moviebowl.app", json(status, body)]]);

    it("passes a clean night, asking production with the secret", async () => {
      const fetchImpl = health(clean);
      expect(await checkFilterMetadata(env, fetchImpl, { now })).toEqual({
        name: "Filter metadata refresh",
        ok: true,
        detail: "completed 2026-12-02T08:00:41.5+00:00, nothing stale or expired",
      });
      expect(fetchImpl.calls[0].url).toBe("https://moviebowl.app/api/health/filter-metadata");
      expect(fetchImpl.calls[0].options.headers.Authorization).toBe("Bearer health");
      expect((await checkFilterMetadata({})).detail).toBe("FILTER_METADATA_HEALTH_SECRET is not set");
    });

    it("passes a check GitHub starts after midnight, before that morning's refresh", async () => {
      const lateStart = new Date("2026-12-03T00:02:57Z");
      expect((await checkFilterMetadata(env, health(clean), { now: lateStart })).ok).toBe(true);
    });

    it("fails when the last day's run is missing, failed or left work", async () => {
      const skipped = { ...clean, latest_run: { ...clean.latest_run, completed_at: "2026-12-01T08:00:00+00:00" } };
      expect((await checkFilterMetadata(env, health(skipped), { now })).detail).toBe("no refresh run in 26 hours (last 2026-12-01T08:00:00+00:00)");

      const undated = { ...clean, latest_run: { ...clean.latest_run, completed_at: "not a date" } };
      expect((await checkFilterMetadata(env, health(undated), { now })).detail).toBe("no refresh run in 26 hours (last not a date)");

      const failed = { ...clean, latest_run: { ...clean.latest_run, status: "failed", failed: 3, remaining_stale: 12 } };
      expect((await checkFilterMetadata(env, health(failed), { now })).detail).toBe(
        "last run failed; last run failed 3 titles; last run left 12 stale",
      );

      expect((await checkFilterMetadata(env, health({ ...clean, latest_run: null }), { now })).detail).toBe("no refresh run on record");
    });

    it("fails on stale or never-fetched titles, abandoned leases and expired copies", async () => {
      const dirty = {
        ...clean,
        never_fetched: 2,
        stale: 1,
        leases: 4,
        expired_snapshots: { ...clean.expired_snapshots, user_watch_events: 7 },
      };
      expect(await checkFilterMetadata(env, health(dirty), { now })).toMatchObject({
        ok: false,
        detail: "2 never fetched; 1 stale; 4 abandoned leases; 7 expired TMDB copies in user_watch_events",
      });
    });

    it("fails on a rejected secret, a reshaped answer or a timeout", async () => {
      expect(await checkFilterMetadata(env, health({ error: "Unauthorized" }, 401), { now })).toMatchObject({ ok: false, detail: "HTTP 401: Unauthorized" });

      // A field that stops arriving is a failure, never a zero.
      const reshaped = await checkFilterMetadata(env, health({ latest_run: clean.latest_run }), { now });
      expect(reshaped.ok).toBe(false);
      expect(reshaped.detail).toContain("? never fetched");

      const slow = fakeFetch([["moviebowl.app", timeout]]);
      expect(await checkFilterMetadata(env, slow, { now })).toMatchObject({ ok: false, detail: "The operation was aborted due to timeout" });
    });

    it("can be pointed at another deployment", async () => {
      const fetchImpl = fakeFetch([["staging.moviebowl.app", json(200, clean)]]);
      await checkFilterMetadata({ ...env, FILTER_METADATA_HEALTH_URL: "https://staging.moviebowl.app/api/health/filter-metadata" }, fetchImpl, { now });
      expect(fetchImpl.calls[0].url).toBe("https://staging.moviebowl.app/api/health/filter-metadata");
    });
  });

  describe("Hulu inside Disney+", () => {
    const provider = (provider_id, provider_name) => ({ provider_id, provider_name });
    const both = [provider(15, "Hulu"), provider(337, "Disney Plus")];
    const tmdb = ({ providers = both, hulu = 1000, disney = 1500, either = 2400 } = {}) => fakeFetch([
      ["/watch/providers/movie", json(200, { results: providers })],
      ["/discover/movie", (url) => {
        const ids = new URL(url).searchParams.get("with_watch_providers");
        return json(200, { total_results: { 15: hulu, 337: disney, "15|337": either }[ids] });
      }],
    ]);

    it("passes while Hulu keeps its own catalog", async () => {
      expect(await checkHuluListing(env, tmdb())).toEqual({
        name: "Hulu listed apart from Disney+",
        ok: true,
        detail: "100 of 1000 Hulu movies are also on Disney+",
      });
      expect((await checkHuluListing({})).detail).toBe("TMDB_READ_ACCESS_TOKEN is not set");
    });

    it("fails when Hulu is dropped, renamed, emptied or mostly listed on Disney+ too", async () => {
      const dropped = await checkHuluListing(env, tmdb({ providers: [both[1]] }));
      expect(dropped).toMatchObject({ ok: false, detail: "TMDB lists no service the app reads as Hulu" });

      const renamed = await checkHuluListing(env, tmdb({ providers: [provider(15, "Hulu on Disney+"), both[1]] }));
      expect(renamed.ok).toBe(false);

      const emptied = await checkHuluListing(env, tmdb({ hulu: 3 }));
      expect(emptied).toMatchObject({ ok: false, detail: "TMDB has only 3 movies on Hulu" });

      const folded = await checkHuluListing(env, tmdb({ disney: 2400 }));
      expect(folded).toMatchObject({ ok: false, detail: "1000 of 1000 Hulu movies are also on Disney+" });
    });

    it("fails on a refused key or an answer without a count", async () => {
      const refused = fakeFetch([["themoviedb", json(401, { status_message: "Invalid API key" })]]);
      expect(await checkHuluListing(env, refused)).toMatchObject({ ok: false, detail: "HTTP 401: Invalid API key" });
      expect(await checkHuluListing(env, tmdb({ hulu: null }))).toMatchObject({ ok: false, detail: "discover answered without a count" });
    });

    const id = "f70dfd4d-dbfb-46b8-abb3-136c841bba11";
    const link = `https://www.hulu.com/watch/${id}`;
    const page = (status, url = `https://www.hulu.com/movie/palm-springs-${id}`) => () =>
      Object.defineProperty(new Response("<html></html>", { status }), "url", { value: url });
    const opened = (response) => checkHuluLink(env, fakeFetch([
      ["watchmode.com", json(200, [source("Hulu", "sub", link)])],
      ["hulu.com", response],
    ]));

    it("passes while the film is at its Hulu address, even if Hulu turns the script away", async () => {
      expect(await opened(page(200))).toEqual({ name: "Hulu link", ok: true, detail: `Palm Springs: ${link} (still there, HTTP 200)` });
      expect((await opened(page(406))).ok).toBe(true);
    });

    it("fails when there is no Hulu link, or it is gone or leads elsewhere", async () => {
      const moved = fakeFetch([["watchmode.com", json(200, [source("Disney+", "sub")])]]);
      expect(await checkHuluLink(env, moved)).toMatchObject({ ok: false, detail: "no Hulu link for Palm Springs (got Disney+ sub)" });
      expect(moved.calls[0].url).toContain("/title/movie-587792/sources/");

      for (const [response, detail] of [
        [page(404), "answered HTTP 404"],
        [page(200, `https://www.disneyplus.com/browse/entity-${id}`), "now goes to www.disneyplus.com"],
        [page(406, "https://www.hulu.com/welcome"), "now goes to https://www.hulu.com/welcome"],
        [timeout, "aborted due to timeout"],
      ]) {
        expect(await opened(response)).toMatchObject({ ok: false, detail: expect.stringContaining(detail) });
      }
    });

    it("tries the address twice before failing", async () => {
      let calls = 0;
      expect((await opened(() => (calls++ ? page(200)() : timeout()))).ok).toBe(true);
      expect(calls).toBe(2);
    });
  });

  it("runs every check and summarizes failures first", async () => {
    const results = await runChecks({}, fakeFetch([]));
    expect(results.map((result) => result.name)).not.toContain("Watchmode rent link");
    const weekly = await runChecks({}, fakeFetch([]), { weekly: true });
    expect(weekly.slice(results.length).map((result) => result.name)).toEqual([
      "Watchmode rent link",
      "Movie of the Night departures",
      "Hulu listed apart from Disney+",
      "Hulu link",
    ]);
    expect(results.map((result) => result.name)).not.toContain("Movie of the Night departures");
    expect(results.at(-1).name).toBe("Filter metadata refresh");
    const summary = formatSummary([...results.slice(0, 1), { name: "Groq describe", ok: true, detail: "a | b" }]);
    expect(summary.split("\n")[0]).toBe("1 of 2 API checks failed.");
    expect(summary).toContain("| Groq describe | ✅ | a \\| b |");
  });
});
