import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), tmdbFetch: vi.fn() }));
vi.mock("../_lib/supabaseAdmin.js", () => ({ getSupabaseAdmin: () => ({ rpc: mocks.rpc }) }));
vi.mock("../_lib/tmdb.js", () => ({ tmdbFetch: mocks.tmdbFetch }));

import vercelConfig from "../../vercel.json";
import handler from "../movie-cache.js";

const TOKEN = "0123456789abcdef0123456789abcdef";

async function open(token = TOKEN, method = "GET") {
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
  await handler({ method, query: { action: "recommendation-preview", token }, headers: {} }, res);
  return res;
}

beforeEach(() => {
  mocks.rpc.mockReset().mockResolvedValue({ data: { tmdb_id: 655, note: "The phone booth.", from_name: "Scott" }, error: null });
  mocks.tmdbFetch.mockReset().mockResolvedValue({ title: "Paris, Texas", release_date: "1984-05-19", poster_path: "/p.jpg" });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("a recommendation link's preview", () => {
  it("is what the link answers first, and steps aside once it has carried on to the app", () => {
    const rewrite = vercelConfig.rewrites.find(({ source }) => source === "/r/:token");
    expect(rewrite.destination).toBe("/api/movie-cache?action=recommendation-preview&token=:token");
    expect(rewrite.missing).toEqual([{ type: "query", key: "open" }]);
  });

  it("names the movie, the note and the poster, and carries a person on", async () => {
    const res = await open();
    expect(res.statusCode).toBe(200);
    expect(res.headers["Content-Type"]).toContain("text/html");
    expect(res.headers["Cache-Control"]).toContain("no-store");
    expect(res.body).toContain('property="og:title" content="Paris, Texas (1984)"');
    expect(res.body).toContain('property="og:description" content="Scott: The phone booth."');
    expect(res.body).toContain('property="og:image" content="https://image.tmdb.org/t/p/w500/p.jpg"');
    expect(res.body).toContain("location.replace");
    expect(res.body).toContain("noindex");
  });

  it("escapes what a person wrote", async () => {
    mocks.rpc.mockResolvedValue({ data: { tmdb_id: 655, note: '"><script>alert(1)</script>', from_name: "<b>S</b>" }, error: null });
    const { body } = await open();
    expect(body).not.toContain("<script>alert");
    expect(body).not.toContain("<b>");
    expect(body).toContain("&quot;&gt;&lt;script&gt;");
  });

  it("still carries a person on when there is nothing to preview", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null });
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000" } });
    for (const res of [await open(), await open()]) {
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain('content="Movie Bowl"');
      expect(res.body).toContain("location.replace");
    }
    mocks.tmdbFetch.mockRejectedValueOnce(new Error("down"));
    expect((await open()).body).toContain("location.replace");
  });

  it("asks nothing about a token that could not be one, and is read only", async () => {
    expect((await open("nope")).statusCode).toBe(200);
    expect((await open(undefined, "POST")).statusCode).toBe(405);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
