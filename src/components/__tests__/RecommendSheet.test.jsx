import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../../lib/recommendations", () => ({ createRecommendation: mocks.create }));

import RecommendSheet from "../RecommendSheet";
import AddMovieModal from "../AddMovieModal";

const movie = { id: "w1", tmdb_id: 655, title: "Paris, Texas", release_date: "1984-05-19", personal_note: "Private thought." };
const URL = "https://moviebowl.app/r/abc";

function setNavigator(name, value) {
  Object.defineProperty(navigator, name, { configurable: true, value });
}

beforeEach(() => {
  mocks.create.mockReset().mockResolvedValue({ ok: true, url: URL });
  setNavigator("share", undefined);
  setNavigator("clipboard", { writeText: vi.fn().mockResolvedValue() });
});
afterEach(() => {
  delete navigator.share;
  delete navigator.clipboard;
});

describe("RecommendSheet", () => {
  it("opens empty, never on your private comment", () => {
    render(<RecommendSheet movie={movie} onClose={() => {}} />);
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(screen.queryByText("Private thought.")).not.toBeInTheDocument();
  });

  it("hands the link to the share sheet and closes", async () => {
    const share = vi.fn().mockResolvedValue();
    setNavigator("share", share);
    const onClose = vi.fn();
    render(<RecommendSheet movie={movie} onClose={onClose} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Watch it." } });
    fireEvent.click(screen.getByRole("button", { name: "Share link" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.create).toHaveBeenCalledWith({ tmdbId: 655, note: "Watch it." });
    expect(share).toHaveBeenCalledWith({ url: URL });
  });

  it("stays open when the share sheet is dismissed, and reuses the link until the words change", async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error("no"), { name: "AbortError" }));
    setNavigator("share", share);
    const onClose = vi.fn();
    render(<RecommendSheet movie={movie} onClose={onClose} />);
    const button = screen.getByRole("button", { name: "Share link" });
    fireEvent.click(button);
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(button).toBeEnabled());
    expect(mocks.create).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "New words" } });
    fireEvent.click(button);
    await waitFor(() => expect(mocks.create).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(button).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });

  it("copies where there is no share sheet, and shows the link when it cannot copy", async () => {
    render(<RecommendSheet movie={movie} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Share link" }));
    await screen.findByRole("button", { name: "Copied" });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(URL);

    navigator.clipboard.writeText.mockRejectedValue(new Error("denied"));
    fireEvent.click(screen.getByRole("button", { name: "Copied" }));
    expect(await screen.findByRole("textbox", { name: "Link" })).toHaveValue(URL);
  });

  it("says why a link could not be made", async () => {
    mocks.create.mockResolvedValue({ ok: false, message: "Could not make the link." });
    render(<RecommendSheet movie={movie} onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Share link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not make the link.");
  });
});

describe("the paper plane on a movie's sheet", () => {
  it("is offered where asked for, and never on a hand-added title", () => {
    const name = /^Recommend "/;
    const { rerender } = render(<AddMovieModal movie={movie} canRecommend onClose={() => {}} />);
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
    rerender(<AddMovieModal movie={movie} onClose={() => {}} />);
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    rerender(<AddMovieModal movie={{ ...movie, tmdb_id: -7 }} canRecommend onClose={() => {}} />);
    expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it("closes only itself on Escape", () => {
    const onClose = vi.fn();
    render(<AddMovieModal movie={movie} canRecommend onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: /^Recommend "/ }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Recommend" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
