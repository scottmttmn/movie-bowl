import { useEffect, useState } from "react";
import { getEnglishWikipediaUrl, getMovieWikidataId } from "../lib/wikipedia";

// After the credits, the article. Shown only once Wikidata names an English
// article, so a movie without one simply has no pill.
export default function WikipediaLink({ movie, className = "" }) {
  const wikidataId = getMovieWikidataId(movie);
  const [article, setArticle] = useState(null);

  useEffect(() => {
    if (!wikidataId) return undefined;
    let isCurrent = true;
    getEnglishWikipediaUrl(wikidataId).then((url) => {
      if (isCurrent) setArticle({ wikidataId, url });
    });
    return () => {
      isCurrent = false;
    };
  }, [wikidataId]);

  // An answer for the movie that was open before this one is not this one's.
  const url = article?.wikidataId === wikidataId ? article.url : null;
  if (!url) return null;

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-2 rounded-full border border-slate-600/70 bg-slate-800/60 py-1 pl-1 pr-3 text-sm text-slate-200 transition hover:border-slate-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-800/70 ${className}`}
    >
      <span aria-hidden="true" className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 font-serif text-[11px] font-bold text-slate-900">
        W
      </span>
      Wikipedia
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 17 17 7M9 7h8v8" />
      </svg>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
