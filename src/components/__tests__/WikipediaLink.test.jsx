import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AddMovieModal from "../AddMovieModal";
import { clearWikipediaArticleCache } from "../../lib/wikipedia";

const ARTICLES = {
  Q160946: "https://en.wikipedia.org/wiki/Paris,_Texas_(film)",
  Q639969: "https://en.wikipedia.org/wiki/Local_Hero_(film)",
};

const paris = {
  id: "watch-paris",
  tmdb_id: 655,
  title: "Paris, Texas",
  release_date: "1984-05-19",
  watched_on: "2026-11-13",
  external_ids: { wikidata_id: "Q160946" },
};

function renderSheet(props) {
  return render(<AddMovieModal movie={paris} onClose={vi.fn()} showWhereToWatch={false} {...props} />);
}

describe("Wikipedia link on a watched movie", () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn(async (url) => {
      const id = new URL(url).searchParams.get("ids");
      const article = ARTICLES[id];
      return {
        ok: true,
        status: 200,
        json: async () => ({ entities: { [id]: { sitelinks: article ? { enwiki: { url: article } } : {} } } }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanup();
    clearWikipediaArticleCache();
    vi.unstubAllGlobals();
  });

  it("links the movie's English article, in a new tab", async () => {
    renderSheet({ showWikipediaLink: true });

    const link = await screen.findByRole("link", { name: /Wikipedia/ });
    expect(link).toHaveAttribute("href", ARTICLES.Q160946);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("stays off sheets that are not about a watched movie", async () => {
    renderSheet();
    await Promise.resolve();
    expect(screen.queryByRole("link", { name: /Wikipedia/ })).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows nothing for a hand-added title or a movie without an article", async () => {
    const { unmount } = renderSheet({
      showWikipediaLink: true,
      movie: { ...paris, tmdb_id: -4, external_ids: undefined, title: "Something with Adam Sandler" },
    });
    expect(screen.queryByRole("link", { name: /Wikipedia/ })).not.toBeInTheDocument();
    unmount();

    renderSheet({ showWikipediaLink: true, movie: { ...paris, external_ids: { wikidata_id: "Q404" } } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("link", { name: /Wikipedia/ })).not.toBeInTheDocument();
  });

  it("follows the sheet to the next movie rather than keeping the last one's article", async () => {
    const { rerender } = renderSheet({ showWikipediaLink: true });
    await screen.findByRole("link", { name: /Wikipedia/ });

    const localHero = { ...paris, id: "watch-local", tmdb_id: 11235, title: "Local Hero", external_ids: { wikidata_id: "Q639969" } };
    rerender(<AddMovieModal movie={localHero} onClose={vi.fn()} showWhereToWatch={false} showWikipediaLink />);

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Wikipedia/ })).toHaveAttribute("href", ARTICLES.Q639969);
    });
  });
});
