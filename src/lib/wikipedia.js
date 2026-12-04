// The English Wikipedia article for a movie, by way of the Wikidata id TMDB
// already returns with its details. Wikidata answers browsers directly
// (`origin=*`), needs no key, and holds no secret, so this is a plain fetch
// rather than another serverless function -- all twelve are spoken for.

const ENWIKI_ARTICLE_PREFIX = "https://en.wikipedia.org/wiki/";
const WIKIDATA_ID_PATTERN = /^Q[1-9]\d*$/;

// Settled answers last the session: an article's address does not move under
// someone reading their history. A failed lookup is not remembered, so the
// next sheet opened asks again.
const articleCache = new Map();
const articleInflight = new Map();

export function clearWikipediaArticleCache() {
  articleCache.clear();
  articleInflight.clear();
}

export function getMovieWikidataId(movie) {
  const id = String(movie?.external_ids?.wikidata_id || "").trim();
  return WIKIDATA_ID_PATTERN.test(id) ? id : null;
}

function readArticleUrl(data, wikidataId) {
  const url = data?.entities?.[wikidataId]?.sitelinks?.enwiki?.url;
  // Only ever link to an English Wikipedia article, whatever comes back.
  return typeof url === "string" && url.startsWith(ENWIKI_ARTICLE_PREFIX) ? url : null;
}

// Resolves to the article URL, or null when there is no English article or
// the lookup failed. Never rejects: a missing link is the whole failure mode.
export function getEnglishWikipediaUrl(wikidataId, { fetchFn = globalThis.fetch } = {}) {
  if (!WIKIDATA_ID_PATTERN.test(String(wikidataId || ""))) return Promise.resolve(null);
  if (articleCache.has(wikidataId)) return Promise.resolve(articleCache.get(wikidataId));
  if (articleInflight.has(wikidataId)) return articleInflight.get(wikidataId);

  const params = new URLSearchParams({
    action: "wbgetentities",
    ids: wikidataId,
    props: "sitelinks/urls",
    sitefilter: "enwiki",
    format: "json",
    origin: "*",
  });
  const request = Promise.resolve()
    .then(() => fetchFn(`https://www.wikidata.org/w/api.php?${params}`))
    .then(async (response) => {
      if (!response?.ok) throw new Error(`Wikidata answered ${response?.status}`);
      const url = readArticleUrl(await response.json(), wikidataId);
      articleCache.set(wikidataId, url);
      return url;
    })
    .catch(() => null)
    .finally(() => {
      articleInflight.delete(wikidataId);
    });

  articleInflight.set(wikidataId, request);
  return request;
}
