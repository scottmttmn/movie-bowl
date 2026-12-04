import { afterEach, describe, expect, it, vi } from "vitest";
import { clearWikipediaArticleCache, getEnglishWikipediaUrl, getMovieWikidataId } from "../wikipedia";

const ARTICLE = "https://en.wikipedia.org/wiki/Paris,_Texas_(film)";

function answer(body, { ok = true, status = 200 } = {}) {
  return vi.fn(async () => ({ ok, status, json: async () => body }));
}

function sitelink(id, url) {
  return { entities: { [id]: { id, sitelinks: url ? { enwiki: { site: "enwiki", url } } : {} } } };
}

describe("wikipedia", () => {
  afterEach(() => {
    clearWikipediaArticleCache();
  });

  it("reads the Wikidata id TMDB returns, and nothing that is not one", () => {
    expect(getMovieWikidataId({ external_ids: { wikidata_id: "Q160946" } })).toBe("Q160946");
    expect(getMovieWikidataId({ external_ids: { wikidata_id: null } })).toBeNull();
    expect(getMovieWikidataId({ external_ids: { wikidata_id: "Q1&ids=Q2" } })).toBeNull();
    expect(getMovieWikidataId({ title: "Something with Adam Sandler" })).toBeNull();
  });

  it("asks Wikidata for the English sitelink only, from the browser", async () => {
    const fetchFn = answer(sitelink("Q160946", ARTICLE));

    await expect(getEnglishWikipediaUrl("Q160946", { fetchFn })).resolves.toBe(ARTICLE);

    const url = new URL(fetchFn.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe("https://www.wikidata.org/w/api.php");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      action: "wbgetentities",
      ids: "Q160946",
      props: "sitelinks/urls",
      sitefilter: "enwiki",
      format: "json",
      origin: "*",
    });
  });

  it("asks once per movie, however many sheets open it", async () => {
    const fetchFn = answer(sitelink("Q160946", ARTICLE));

    const [first, second] = await Promise.all([
      getEnglishWikipediaUrl("Q160946", { fetchFn }),
      getEnglishWikipediaUrl("Q160946", { fetchFn }),
    ]);
    await getEnglishWikipediaUrl("Q160946", { fetchFn });

    expect([first, second]).toEqual([ARTICLE, ARTICLE]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("answers null for a movie with no English article, and remembers that", async () => {
    const fetchFn = answer(sitelink("Q999", null));

    await expect(getEnglishWikipediaUrl("Q999", { fetchFn })).resolves.toBeNull();
    await expect(getEnglishWikipediaUrl("Q999", { fetchFn })).resolves.toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("never links anywhere but English Wikipedia", async () => {
    const fetchFn = answer(sitelink("Q160946", "https://example.com/wiki/Paris"));
    await expect(getEnglishWikipediaUrl("Q160946", { fetchFn })).resolves.toBeNull();
  });

  it("fails quietly and asks again next time", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(getEnglishWikipediaUrl("Q160946", { fetchFn: offline })).resolves.toBeNull();

    const refused = answer({}, { ok: false, status: 429 });
    await expect(getEnglishWikipediaUrl("Q160946", { fetchFn: refused })).resolves.toBeNull();

    const fetchFn = answer(sitelink("Q160946", ARTICLE));
    await expect(getEnglishWikipediaUrl("Q160946", { fetchFn })).resolves.toBe(ARTICLE);
  });

  it("makes no request without a Wikidata id", async () => {
    const fetchFn = vi.fn();
    await expect(getEnglishWikipediaUrl(null, { fetchFn })).resolves.toBeNull();
    await expect(getEnglishWikipediaUrl("tt0087884", { fetchFn })).resolves.toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});
