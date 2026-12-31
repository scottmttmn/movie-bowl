import { describe, expect, it, vi } from "vitest";
import handler from "../_lib/usageCounts.js";

function response() {
  return {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

const env = { FILTER_METADATA_HEALTH_SECRET: "s3cret" };
const now = new Date("2026-12-14T14:00:00Z");
const request = (authorization, method = "GET") => ({ method, headers: authorization ? { authorization } : {} });

// A PostgREST builder stand-in: records the filters and answers a count for a
// head request, or one page of rows for a ranged one.
function fakeAdmin({ counts = {}, rows = {}, error = null } = {}) {
  const calls = [];
  const from = vi.fn((table) => {
    const call = { table, filters: [] };
    calls.push(call);
    const builder = {
      select(columns, options) { call.columns = columns; call.head = Boolean(options?.head); return builder; },
      gte(column, value) { call.filters.push(["gte", column, value]); return call.head ? Promise.resolve({ count: counts[table] ?? 0, error }) : builder; },
      eq(column, value) { call.filters.push(["eq", column, value]); return builder; },
      not(column, op, value) { call.filters.push(["not", column, op, value]); return builder; },
      order() { return builder; },
      range(start, end) {
        const page = (rows[table] || []).slice(start, end + 1);
        return Promise.resolve({ data: error ? null : page, error });
      },
    };
    return builder;
  });
  return { from, calls };
}

describe("api/health/usage", () => {
  it("answers a week of counts to the secret, uncached, with no ids in it", async () => {
    const admin = fakeAdmin({
      counts: { profiles: 3, bowls: 2, bowl_draw_events: 5, user_watch_events: 4 },
      rows: {
        bowl_movies: [{ bowl_id: "a" }, { bowl_id: "a" }, { bowl_id: "b" }],
        bowl_draw_events: [{ bowl_id: "b" }, { bowl_id: "c" }],
      },
    });
    const res = response();
    await handler(request("Bearer s3cret"), res, { admin, env, now });
    expect(res.statusCode).toBe(200);
    expect(res.headers["Cache-Control"]).toBe("private, no-store");
    expect(res.body).toEqual({
      since: "2026-12-07T14:00:00.000Z",
      until: "2026-12-14T14:00:00.000Z",
      new_accounts: 3,
      new_bowls: 2,
      active_bowls: 3,
      draws: 5,
      solo_draws: 4,
    });
    const columns = admin.calls.map(({ table, columns, filters }) => [table, columns, filters[0]]);
    expect(columns).toEqual(expect.arrayContaining([
      ["profiles", "id", ["gte", "created_at", "2026-12-07T14:00:00.000Z"]],
      ["bowls", "id", ["gte", "created_at", "2026-12-07T14:00:00.000Z"]],
      ["bowl_movies", "bowl_id", ["gte", "added_at", "2026-12-07T14:00:00.000Z"]],
      ["bowl_draw_events", "bowl_id", ["gte", "drawn_at", "2026-12-07T14:00:00.000Z"]],
      ["user_watch_events", "id", ["eq", "source_kind", "solo_draw"]],
    ]));
    const solo = admin.calls.find(({ table }) => table === "user_watch_events");
    expect(solo.filters.at(-1)).toEqual(["gte", "created_at", "2026-12-07T14:00:00.000Z"]);
    // A movie marked "I watched it" was not drawn, for the bowl or for you.
    const draws = admin.calls.find(({ table, head }) => table === "bowl_draw_events" && head);
    expect(solo.filters).toContainEqual(["eq", "marked_watched", false]);
    expect(draws.filters).toContainEqual(["eq", "marked_watched", false]);
  });

  it("counts distinct bowls past one page of rows", async () => {
    const many = Array.from({ length: 1500 }, (_, i) => ({ bowl_id: `bowl-${i % 1200}` }));
    const admin = fakeAdmin({ rows: { bowl_movies: many } });
    const res = response();
    await handler(request("Bearer s3cret"), res, { admin, env, now });
    expect(res.body.active_bowls).toBe(1200);
  });

  it("refuses anyone without the secret before reading anything", async () => {
    for (const authorization of [undefined, "Bearer wrong", "Bearer s3cret-and-more", "s3cret"]) {
      const admin = fakeAdmin();
      const res = response();
      await handler(request(authorization), res, { admin, env, now });
      expect(res.statusCode).toBe(401);
      expect(admin.from).not.toHaveBeenCalled();
    }
  });

  it("is GET only, and off without a configured secret", async () => {
    const posted = response();
    await handler(request("Bearer s3cret", "POST"), posted, { admin: fakeAdmin(), env, now });
    expect(posted.statusCode).toBe(405);

    const admin = fakeAdmin();
    const off = response();
    await handler(request("Bearer "), off, { admin, env: {}, now });
    expect(off.statusCode).toBe(503);
    expect(admin.from).not.toHaveBeenCalled();
  });

  it("answers a generic 500 when the database fails, logging only its code", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = response();
    await handler(request("Bearer s3cret"), res, { admin: fakeAdmin({ error: { code: "42501", message: "permission denied" } }), env, now });
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "Usage is unavailable" });
    expect(error).toHaveBeenCalledWith("[api/health/usage] Could not count usage", "42501");
    error.mockRestore();
  });
});
