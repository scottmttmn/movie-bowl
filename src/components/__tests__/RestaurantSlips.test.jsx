import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import MovieActionCard from "../MovieActionCard";
import WatchedMoviesStrip from "../WatchedMoviesStrip";
import { BowlKindProvider } from "../../context/BowlKindContext";

const slip = { id: "r1", tmdb_id: null, title: "La Rana Bistro", cuisine: "Mediterranean", added_by: "u1" };

afterEach(cleanup);

describe("restaurant slips", () => {
  it("shows a restaurant as its slip, without the Custom mark a hand-added movie gets", () => {
    render(<BowlKindProvider value="restaurants"><MovieActionCard movie={slip} /></BowlKindProvider>);
    expect(screen.getByRole("button", { name: "Details for La Rana Bistro" })).toHaveTextContent("Mediterranean");
    expect(screen.queryByText("Custom")).not.toBeInTheDocument();
  });

  it("leaves a movie card as it was outside a restaurant bowl", () => {
    render(<MovieActionCard movie={{ ...slip, cuisine: undefined, title: "Something with Adam Sandler" }} />);
    expect(screen.getByText("Custom")).toBeInTheDocument();
  });

  it("names the drawn list Been there", () => {
    render(<BowlKindProvider value="restaurants"><WatchedMoviesStrip movies={[{ ...slip, drawn_at: "2026-11-08" }]} /></BowlKindProvider>);
    expect(screen.getByRole("heading", { name: /Been there/ })).toBeInTheDocument();
    expect(screen.queryByText(/watched/i)).not.toBeInTheDocument();
  });

  it("shows an anything slip with its tag, and names the drawn list Drawn", () => {
    const pottery = { id: "s1", tmdb_id: -1, title: "Pottery class", cuisine: "Out", added_by: "u1" };
    render(<BowlKindProvider value="anything" emoji={"\u{1F4A1}"}><MovieActionCard movie={pottery} /></BowlKindProvider>);
    const card = screen.getByRole("button", { name: "Details for Pottery class" });
    expect(card).toHaveTextContent("Out");
    expect(card).toHaveTextContent("\u{1F4A1}");
    expect(screen.queryByText("Custom")).not.toBeInTheDocument();
    cleanup();
    render(<BowlKindProvider value="anything"><WatchedMoviesStrip movies={[{ ...pottery, drawn_at: "2026-12-02" }]} /></BowlKindProvider>);
    expect(screen.getByRole("heading", { name: /Drawn/ })).toBeInTheDocument();
  });
});
