import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import MyMoviesStrip from "../MyMoviesStrip";
import WatchedMovieCard from "../WatchedMovieCard";
import WatchedMoviesStrip from "../WatchedMoviesStrip";
import { MY_MOVIE_ELIGIBILITY_STATUS } from "../../hooks/useMyMovieEligibility";

describe("movie strip components", () => {
  afterEach(() => {
    cleanup();
  });

  // The card carries no delete of its own now. The poster is the whole of it:
  // it opens the details, and the details are where deleting happens.
  it("makes the poster the way into a movie's details", () => {
    const onViewMovie = vi.fn();
    const movies = [
      { id: "1", source: "added", title: "Movie One", poster_path: "/one.jpg", added_at: "2026-02-23T00:00:00.000Z" },
      { id: "2", source: "added", title: "Wildcard", tmdb_id: null, poster_path: null },
    ];

    render(<MyMoviesStrip movies={movies} onViewMovie={onViewMovie} />);

    const poster = screen.getByRole("button", { name: "Details for Movie One" });
    expect(poster).toContainElement(screen.getByAltText("Movie One"));
    fireEvent.click(poster);

    expect(screen.getAllByText("Custom").length).toBeGreaterThan(0);
    // The strip hands over what it is showing too, so the sheet can step.
    expect(onViewMovie).toHaveBeenCalledWith(
      expect.objectContaining({ id: "1" }),
      [expect.objectContaining({ id: "1" }), expect.objectContaining({ id: "2" })],
    );
    expect(screen.queryByRole("button", { name: /^Delete/ })).not.toBeInTheDocument();
  });

  it("shows syncing state and holds the poster shut until the row persists", () => {
    const onViewMovie = vi.fn();
    const movies = [
      {
        id: "temp:1",
        local_temp_id: "temp:1",
        local_status: "syncing",
        title: "Movie Pending",
        source: "added",
        added_at: "2026-03-06T00:00:00.000Z",
      },
    ];

    render(<MyMoviesStrip movies={movies} onViewMovie={onViewMovie} />);

    expect(screen.getByText(/syncing\.\.\./i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Details for Movie Pending" })).toBeDisabled();
  });

  // jsdom has no hover, so this holds the structure that makes it work: the
  // ribbon has to sit inside the element that lifts, or the card rises and
  // leaves it hanging where the card used to be.
  it("lifts the favorite ribbon with its poster, and neither while syncing", () => {
    render(
      <MyMoviesStrip
        movies={[
          { id: "1", source: "added", title: "Movie One", poster_path: "/one.jpg" },
          { id: "temp:2", local_temp_id: "temp:2", local_status: "syncing", source: "added", title: "Movie Pending" },
        ]}
        onViewMovie={vi.fn()}
        onTogglePin={vi.fn()}
      />
    );

    const lift = screen.getByRole("button", { name: "Details for Movie One" }).parentElement;
    expect(lift).toHaveClass("hover:-translate-y-1");
    expect(lift).toContainElement(screen.getByRole("button", { name: /^Favorite "Movie One"/ }));

    const pending = screen.getByRole("button", { name: "Details for Movie Pending" }).parentElement;
    expect(pending).not.toHaveClass("hover:-translate-y-1");
  });

  it("does not render pending badge for added items", () => {
    const movies = [
      { id: "a1", source: "added", title: "Added Title", added_at: "2026-03-06T00:00:00.000Z" },
    ];
    render(<MyMoviesStrip movies={movies} onViewMovie={vi.fn()} />);
    const addedCard = screen.getAllByText(/Added Title/i)[0].closest("article");
    expect(addedCard).not.toHaveAttribute("data-filter-excluded");
    expect(screen.queryByText(/pending/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/syncing/i)).not.toBeInTheDocument();
  });

  it("stably orders eligible movies first, greys exclusions, and leaves them openable", () => {
    const onViewMovie = vi.fn();
    const movies = [
      { id: "a1", source: "added", title: "Excluded First" },
      { id: "a2", source: "added", title: "Eligible First" },
      { id: "a3", source: "added", title: "Excluded Second" },
      { id: "a4", source: "added", title: "Eligible Second" },
    ];

    const { container } = render(
      <MyMoviesStrip
        movies={movies}
        onViewMovie={onViewMovie}
        eligibilityStatus={MY_MOVIE_ELIGIBILITY_STATUS.ready}
        eligibleMovieIds={["a2", "a4"]}
      />
    );

    const cards = [...container.querySelectorAll("article")];
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining("Eligible First"),
      expect.stringContaining("Eligible Second"),
      expect.stringContaining("Excluded First"),
      expect.stringContaining("Excluded Second"),
    ]);
    expect(cards[0]).not.toHaveAttribute("data-filter-excluded");
    expect(cards[2]).toHaveAttribute("data-filter-excluded", "true");
    expect(cards[2]).toHaveTextContent("Outside current filters");

    const excludedPoster = screen.getByRole("button", { name: "Details for Excluded First" });
    expect(excludedPoster).toBeEnabled();
    fireEvent.click(excludedPoster);
    // In the order the cards stand, not the order they were added.
    expect(onViewMovie).toHaveBeenCalledWith(
      expect.objectContaining({ id: "a1" }),
      ["a2", "a4", "a1", "a3"].map((id) => expect.objectContaining({ id })),
    );
  });

  // A sheet steps through what the strip shows: a search narrows it, and a
  // card still saving has no sheet to step to.
  it("hands a sheet only the cards it can step to", () => {
    const onViewMovie = vi.fn();
    const movies = [
      { id: "s1", source: "added", title: "Saving", local_status: "syncing" },
      ...Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, source: "added", title: i % 3 === 0 ? `Alien ${i}` : `Other ${i}` })),
    ];
    render(<MyMoviesStrip movies={movies} onViewMovie={onViewMovie} isSearching query="alien" onQueryChange={vi.fn()} onCloseSearch={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Details for Alien 3" }));
    expect(onViewMovie).toHaveBeenCalledWith(
      expect.objectContaining({ id: "m3" }),
      ["m0", "m3", "m6"].map((id) => expect.objectContaining({ id })),
    );

    cleanup();
    const onSelectMovie = vi.fn();
    const watched = Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`, title: i < 2 ? `Jaws ${i}` : `Film ${i}` }));
    render(<WatchedMoviesStrip movies={watched} onSelectMovie={onSelectMovie} />);
    fireEvent.click(screen.getByRole("button", { name: "Search watched movies" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search watched movies" }), { target: { value: "jaws" } });
    fireEvent.click(screen.getAllByText("Jaws 1")[0].closest("button"));
    expect(onSelectMovie).toHaveBeenCalledWith(
      expect.objectContaining({ id: "w1" }),
      ["w0", "w1"].map((id) => expect.objectContaining({ id })),
    );
  });

  it("puts syncing movies last while preserving persisted order before resolution", () => {
    const movies = [
      { id: "sync", source: "added", title: "Syncing Movie", local_status: "syncing" },
      { id: "eligible", source: "added", title: "Eligible Movie" },
      { id: "excluded", source: "added", title: "Excluded Movie" },
    ];
    const { container, rerender } = render(
      <MyMoviesStrip
        movies={movies}
        onViewMovie={vi.fn()}
        eligibilityStatus={MY_MOVIE_ELIGIBILITY_STATUS.checking}
      />
    );

    expect([...container.querySelectorAll("article")].map((card) => card.textContent)).toEqual([
      expect.stringContaining("Eligible Movie"),
      expect.stringContaining("Excluded Movie"),
      expect.stringContaining("Syncing Movie"),
    ]);

    rerender(
      <MyMoviesStrip
        movies={movies}
        onViewMovie={vi.fn()}
        eligibilityStatus={MY_MOVIE_ELIGIBILITY_STATUS.ready}
        eligibleMovieIds={["eligible"]}
      />
    );

    const cards = [...container.querySelectorAll("article")];
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining("Eligible Movie"),
      expect.stringContaining("Excluded Movie"),
      expect.stringContaining("Syncing Movie"),
    ]);
    expect(cards[2]).not.toHaveAttribute("data-filter-excluded");
  });

  it("offers the manual filter-match gate and reports checking state", () => {
    const onRunEligibilityLookups = vi.fn();
    const props = {
      movies: [{ id: "a1", source: "added", title: "Movie One" }],
      onViewMovie: vi.fn(),
      onRunEligibilityLookups,
    };
    const { rerender } = render(
      <MyMoviesStrip
        {...props}
        eligibilityStatus={MY_MOVIE_ELIGIBILITY_STATUS.manual}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /check filter matches/i }));
    expect(onRunEligibilityLookups).toHaveBeenCalledTimes(1);

    rerender(
      <MyMoviesStrip
        {...props}
        eligibilityStatus={MY_MOVIE_ELIGIBILITY_STATUS.checking}
      />
    );
    expect(screen.getByRole("status")).toHaveTextContent("Previewing filter matches");
  });

  it("orders a pinned eligible movie first without lifting a pinned exclusion", () => {
    const onTogglePin = vi.fn();
    const movies = [
      { id: "eligible", source: "added", title: "Eligible" },
      { id: "excluded-pinned", source: "added", title: "Excluded Pinned", is_pinned: true },
      { id: "excluded", source: "added", title: "Excluded" },
      { id: "eligible-pinned", source: "added", title: "Eligible Pinned", is_pinned: true },
      { id: "syncing", source: "added", title: "Syncing", local_status: "syncing" },
    ];

    const { container } = render(
      <MyMoviesStrip
        movies={movies}
        onViewMovie={vi.fn()}
        onTogglePin={onTogglePin}
        eligibilityStatus={MY_MOVIE_ELIGIBILITY_STATUS.ready}
        eligibleMovieIds={["eligible", "eligible-pinned"]}
      />
    );

    const cards = [...container.querySelectorAll("article")];
    expect(cards.map((card) => card.textContent)).toEqual([
      expect.stringContaining("Eligible Pinned"),
      expect.stringContaining("Eligible"),
      expect.stringContaining("Excluded Pinned"),
      expect.stringContaining("Excluded"),
      expect.stringContaining("Syncing"),
    ]);
    expect(screen.queryByText("Favorite", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByText(/Up first when you're picked/i)).not.toBeInTheDocument();
    expect(cards[2]).toHaveAttribute("data-filter-excluded", "true");
    expect(cards[2]).toContainElement(screen.getByRole("img", { name: "Favorite", exact: true }));
    expect(screen.queryByText(/Outside tonight's filters/i)).not.toBeInTheDocument();

    const pressedPins = screen.getAllByRole("button", { pressed: true });
    expect(pressedPins).toHaveLength(1);
    expect(
      screen.queryByRole("button", { name: /remove "excluded pinned" from favorites/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /favorite "excluded"/i })
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /favorite "eligible"/i })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: /favorite "syncing"/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /favorite "eligible"/i }));
    expect(onTogglePin).toHaveBeenCalledWith(
      expect.objectContaining({ id: "eligible" }),
      true
    );
  });

  it("explains title-first and keeps only the saved pin icon on the poster", () => {
    render(
      <MyMoviesStrip
        movies={[{ id: "pinned", source: "added", title: "Pinned Movie", is_pinned: true }]}
        onViewMovie={vi.fn()}
        onTogglePin={vi.fn()}
        drawMethod="title_first"
      />
    );

    expect(screen.getByText(/title-first, so favorites don't change anything/i)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Favorite", exact: true })).toBeInTheDocument();
    expect(screen.queryByText("Favorite", { exact: true })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /unpin/i })).not.toBeInTheDocument();
  });

  it("omits the optional pin control when no pin callback is supplied", () => {
    render(
      <MyMoviesStrip
        movies={[{ id: "movie", source: "added", title: "Movie" }]}
        onViewMovie={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: /favorite "movie"/i })).not.toBeInTheDocument();
  });

  it("leaves a watched starter pack pick's pack to its sheet", () => {
    render(
      <WatchedMovieCard
        movie={{
          id: "w2",
          title: "Memento",
          poster_path: "/memento.jpg",
          added_by: null,
          added_by_name: "Nolan: The '00s",
          starter_pack: "nolan-2000s",
        }}
      />
    );

    // The pack is named in the movie's sheet; the poster keeps its corner free.
    expect(screen.queryByRole("img", { name: /pack/ })).not.toBeInTheDocument();
  });

  it("renders WatchedMovieCard and forwards click", () => {
    const onClick = vi.fn();
    render(
      <WatchedMovieCard
        movie={{
          id: "w1",
          title: "Arrival",
          poster_path: "/arrival.jpg",
          added_by: "dan-user-id",
          profiles: { display_name: "Dan" },
          drawn_by: "scott-user-id",
        }}
        onClick={onClick}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /arrival/i }));
    expect(screen.getByAltText("Arrival")).toBeInTheDocument();
    // Who added it is the movie sheet's to say, not a badge on the poster.
    expect(screen.queryByRole("img", { name: "Added by Dan" })).not.toBeInTheDocument();
    expect(onClick).toHaveBeenCalledWith(expect.objectContaining({ id: "w1" }));
  });

  it("shows custom badge on watched custom entries", () => {
    render(<WatchedMovieCard movie={{ id: "w1", title: "Wildcard", tmdb_id: null }} />);
    expect(screen.getByText("Custom")).toBeInTheDocument();
  });

  it("renders WatchedMoviesStrip posters", () => {
    const movies = [
      { id: "1", title: "Movie One", poster_path: "/one.jpg" },
      { id: "2", title: "Movie Two", poster_path: "/two.jpg" },
    ];
    render(<WatchedMoviesStrip movies={movies} />);
    expect(screen.getByText("2 watched")).toBeInTheDocument();
    expect(screen.getByAltText("Movie One")).toBeInTheDocument();
    expect(screen.getByAltText("Movie Two")).toBeInTheDocument();
  });

  it("shows an empty spot rather than a zero count or a toggle when nothing is watched", () => {
    render(<WatchedMoviesStrip movies={[]} isExpanded={false} onToggleExpanded={vi.fn()} />);
    expect(screen.getByRole("img", { name: "Nothing watched yet" })).toBeInTheDocument();
    expect(screen.queryByText(/watched$/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /show|hide/i })).not.toBeInTheDocument();
  });

  it("can collapse watched posters while keeping its count visible", () => {
    const onToggleExpanded = vi.fn();
    render(
      <WatchedMoviesStrip
        movies={[{ id: "1", title: "Movie One", poster_path: "/one.jpg" }]}
        isExpanded={false}
        onToggleExpanded={onToggleExpanded}
      />
    );

    expect(screen.getByText("1 watched")).toBeInTheDocument();
    expect(screen.queryByAltText("Movie One")).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /^Watched\s+1 watched/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(onToggleExpanded).toHaveBeenCalledTimes(1);
  });
});
