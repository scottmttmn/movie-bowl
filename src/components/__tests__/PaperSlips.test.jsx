import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import MovieActionCard from "../MovieActionCard";
import WatchedMoviesStrip from "../WatchedMoviesStrip";
import { BowlKindProvider } from "../../context/BowlKindContext";

const pottery = { id: "s1", tmdb_id: -1, title: "Pottery class", cuisine: "Out", added_by: "u1" };

afterEach(cleanup);

describe("paper slips", () => {
  it("shows a slip with its emoji and tag, without the Custom mark a hand-added movie gets", () => {
    render(<BowlKindProvider value="anything" emoji={"\u{1F4A1}"}><MovieActionCard movie={pottery} /></BowlKindProvider>);
    const card = screen.getByRole("button", { name: "Details for Pottery class" });
    expect(card).toHaveTextContent("Out");
    expect(card).toHaveTextContent("\u{1F4A1}");
    expect(screen.queryByText("Custom")).not.toBeInTheDocument();
  });

  it("leaves a movie card as it was outside an anything bowl", () => {
    render(<MovieActionCard movie={{ ...pottery, cuisine: undefined, title: "Something with Adam Sandler" }} />);
    expect(screen.getByText("Custom")).toBeInTheDocument();
  });

  it("names the drawn list Drawn", () => {
    render(<BowlKindProvider value="anything"><WatchedMoviesStrip movies={[{ ...pottery, drawn_at: "2026-12-02" }]} /></BowlKindProvider>);
    expect(screen.getByRole("heading", { name: /Drawn/ })).toBeInTheDocument();
    expect(screen.queryByText(/watched/i)).not.toBeInTheDocument();
  });
});
