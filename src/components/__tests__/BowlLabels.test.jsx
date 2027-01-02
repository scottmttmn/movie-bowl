import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TopNav from "../TopNav";

// jsdom lays nothing out, so the page's controls are given a size by hand;
// where the labels land is e2e/help.e2e.js's.
function renderPage(path, { onFilters = vi.fn(), labelled = true } = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <TopNav homeBowlId="b1" />
      <header>{labelled && <button type="button" data-help-label="Filters" onClick={onFilters}>f</button>}</header>
    </MemoryRouter>
  );
  fireEvent.click(screen.getByRole("button", { name: "Help" }));
  return { onFilters };
}

describe("? on a bowl's page", () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ left: 100, top: 90, width: 44, height: 44 });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("names the page's controls, and a label closes the help and presses its control", () => {
    const { onFilters } = renderPage("/bowl/b1");
    expect(screen.queryByRole("textbox", { name: "Question" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    expect(onFilters).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Help" })).not.toBeInTheDocument();
  });

  it("closes on a tap anywhere else without pressing anything", () => {
    const { onFilters } = renderPage("/bowl/b1");
    fireEvent.click(screen.getByRole("dialog", { name: "Help" }));
    expect(screen.queryByRole("dialog", { name: "Help" })).not.toBeInTheDocument();
    expect(onFilters).not.toHaveBeenCalled();
  });

  it("leads on to the question box", async () => {
    renderPage("/bowl/b1");
    fireEvent.click(screen.getByRole("button", { name: "How do I…" }));
    expect(await screen.findByRole("textbox", { name: "Question" })).toHaveFocus();
  });

  it("asks straight away off a bowl's page, or where nothing is labelled", async () => {
    renderPage("/settings");
    expect(await screen.findByRole("textbox", { name: "Question" })).toBeInTheDocument();
    cleanup();
    renderPage("/bowl/b1", { labelled: false });
    expect(await screen.findByRole("textbox", { name: "Question" })).toBeInTheDocument();
  });
});
