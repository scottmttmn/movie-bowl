import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SlipSheet from "../SlipSheet";
import { BowlKindProvider } from "../../context/BowlKindContext";

const pottery = { id: "s1", tmdb_id: -1, title: "Pottery class", cuisine: "Out", link: "https://www.claywork.example/night", added_by: "u1" };

afterEach(cleanup);

describe("SlipSheet", () => {
  it("gives a slip its link as the one button, named by the site", () => {
    render(
      <BowlKindProvider value="anything" emoji={"\u{1F4A1}"}>
        <SlipSheet slip={pottery} onClose={vi.fn()} />
      </BowlKindProvider>
    );
    const link = screen.getByRole("link", { name: "claywork.example" });
    expect(link).toHaveAttribute("href", "https://www.claywork.example/night");
    expect(link.className).toContain("btn-primary");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByText("Restaurant")).not.toBeInTheDocument();
  });

  it("makes a Maps link Directions, a converted restaurant's included", () => {
    const converted = "https://www.google.com/maps/search/?api=1&query=La%20Rana&query_place_id=ChIJlarana";
    render(
      <BowlKindProvider value="anything">
        <SlipSheet slip={{ ...pottery, title: "La Rana", cuisine: "Mediterranean", link: converted }} onClose={vi.fn()} />
      </BowlKindProvider>
    );
    expect(screen.getByRole("link", { name: "Directions" })).toHaveAttribute("href", converted);
  });

  it("offers no button for a slip without a link, and never a Maps search", () => {
    render(
      <BowlKindProvider value="anything">
        <SlipSheet slip={{ ...pottery, link: null }} onClose={vi.fn()} />
      </BowlKindProvider>
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
