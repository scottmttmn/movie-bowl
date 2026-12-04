import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tmdbFetch: vi.fn(),
}));

vi.mock("../_lib/tmdb.js", () => ({
  tmdbFetch: mocks.tmdbFetch,
}));

import handler from "../tmdb/movie/details.js";

function createRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe("api/tmdb/movie/details", () => {
  beforeEach(() => {
    mocks.tmdbFetch.mockReset();
  });

  it("rejects unsupported methods and a missing id", async () => {
    const methodRes = createRes();
    await handler({ method: "POST", query: { id: "655" } }, methodRes);
    expect(methodRes.statusCode).toBe(405);

    const idRes = createRes();
    await handler({ method: "GET", query: {} }, idRes);
    expect(idRes.statusCode).toBe(400);
    expect(mocks.tmdbFetch).not.toHaveBeenCalled();
  });

  // The Wikidata id rides along with the details the sheet already loads, so
  // the Wikipedia link costs no extra TMDB call and no function of its own.
  it("asks TMDB for the external ids alongside the details in one call", async () => {
    mocks.tmdbFetch.mockResolvedValue({ id: 655, title: "Paris, Texas", external_ids: { wikidata_id: "Q160946" } });
    const res = createRes();

    await handler({ method: "GET", query: { id: "655" } }, res);

    expect(mocks.tmdbFetch).toHaveBeenCalledTimes(1);
    expect(mocks.tmdbFetch).toHaveBeenCalledWith("/movie/655?append_to_response=release_dates,videos,external_ids");
    expect(res.statusCode).toBe(200);
    expect(res.body.external_ids.wikidata_id).toBe("Q160946");
  });
});
