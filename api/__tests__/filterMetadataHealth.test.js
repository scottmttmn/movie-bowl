import { describe, expect, it, vi } from "vitest";
import handler from "../_lib/filterMetadataHealth.js";

function response() {
  return {
    headers: {},
    setHeader(key, value) { this.headers[key] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

const env = { FILTER_METADATA_HEALTH_SECRET: "s3cret" };
const health = { latest_run: { status: "completed", completed_at: "2026-12-02T08:00:00+00:00", failed: 0, remaining_stale: 0 }, never_fetched: 0 };
const fakeAdmin = (result = { data: health, error: null }) => ({ rpc: vi.fn(async () => result) });
const request = (authorization, method = "GET") => ({ method, headers: authorization ? { authorization } : {} });

describe("api/health/filter-metadata", () => {
  it("answers the counts to the secret, uncached", async () => {
    const admin = fakeAdmin();
    const res = response();
    await handler(request("Bearer s3cret"), res, { admin, env });
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual(health);
    expect(res.headers["Cache-Control"]).toBe("private, no-store");
    expect(admin.rpc).toHaveBeenCalledWith("get_tmdb_filter_metadata_health");
  });

  it("refuses anyone without the secret before reading anything", async () => {
    for (const authorization of [undefined, "Bearer wrong", "Bearer s3cret-and-more", "s3cret"]) {
      const admin = fakeAdmin();
      const res = response();
      await handler(request(authorization), res, { admin, env });
      expect(res.statusCode).toBe(401);
      expect(admin.rpc).not.toHaveBeenCalled();
    }
  });

  it("is GET only, and off without a configured secret", async () => {
    const posted = response();
    await handler(request("Bearer s3cret", "POST"), posted, { admin: fakeAdmin(), env });
    expect(posted.statusCode).toBe(405);

    const admin = fakeAdmin();
    const off = response();
    await handler(request("Bearer "), off, { admin, env: {} });
    expect(off.statusCode).toBe(503);
    expect(admin.rpc).not.toHaveBeenCalled();
  });

  it("answers a generic 500 when the database fails, logging only its code", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = response();
    await handler(request("Bearer s3cret"), res, { admin: fakeAdmin({ data: null, error: { code: "42883", message: "function missing" } }), env });
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "Health is unavailable" });
    expect(error).toHaveBeenCalledWith("[api/health/filter-metadata] Could not read the refresh health", "42883");
    error.mockRestore();
  });
});
