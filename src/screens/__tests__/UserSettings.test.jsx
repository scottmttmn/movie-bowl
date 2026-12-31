import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTOSAVE_DELAY_MS } from "../../hooks/useAutosave";

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  locationHash: "",
  deleteMyAccount: vi.fn(),
  hook: {
    displayName: "Scott",
    accountEmail: "owner@example.com",
    streamingServices: [],
    defaultDrawSettings: {
      prioritizeStreaming: false,
      useStreamingRank: true,
      theaterModeEnabled: false,
      prerollCaptionsEnabled: false,
      theaterTrailerCount: 3,
      selectedRatings: ["G", "PG", "PG-13", "R", "NC-17"],
      includeUnknownRatings: true,
      selectedGenres: null,
      includeUnknownGenres: true,
      runtimeMinMinutes: 0,
      runtimeMaxMinutes: 500,
      includeUnknownRuntime: true,
    },
    removeFromBowlsOnSoloDraw: false,
    setStreamingServices: vi.fn(),
    setDefaultDrawSettings: vi.fn(),
    setRemoveFromBowlsOnSoloDraw: vi.fn(),
    setDisplayName: vi.fn(),
    toggleService: vi.fn(),
    loading: false,
    saveStreamingServices: vi.fn(),
    saveDefaultDrawSettings: vi.fn(),
    saveRemoveFromBowlsOnSoloDraw: vi.fn(),
    saveDisplayName: vi.fn(),
  },
}));

vi.mock("../../lib/account", () => ({
  deleteMyAccount: (...args) => mocks.deleteMyAccount(...args),
}));

vi.mock("../../hooks/useUserStreamingServices", () => ({
  default: () => mocks.hook,
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mocks.navigate,
    useLocation: () => ({ hash: mocks.locationHash }),
  };
});

import UserSettings from "../UserSettings";

function renderSettings() {
  return render(<UserSettings />);
}

describe("UserSettings", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.navigate.mockReset();
    mocks.locationHash = "";
    mocks.hook.streamingServices = ["Netflix", "Hulu"];
    mocks.hook.displayName = "Scott";
    mocks.hook.accountEmail = "owner@example.com";
    mocks.hook.defaultDrawSettings = {
      prioritizeStreaming: false,
      useStreamingRank: true,
      theaterModeEnabled: false,
      prerollCaptionsEnabled: false,
      theaterTrailerCount: 3,
      selectedRatings: ["G", "PG", "PG-13", "R", "NC-17"],
      includeUnknownRatings: true,
      selectedGenres: null,
      includeUnknownGenres: true,
      runtimeMinMinutes: 0,
      runtimeMaxMinutes: 500,
      includeUnknownRuntime: true,
    };
    mocks.hook.removeFromBowlsOnSoloDraw = false;
    mocks.hook.setStreamingServices.mockReset();
    mocks.hook.setDefaultDrawSettings.mockReset();
    mocks.hook.setRemoveFromBowlsOnSoloDraw.mockReset();
    mocks.hook.setDisplayName.mockReset();
    mocks.hook.toggleService.mockReset();
    mocks.hook.loading = false;
    mocks.hook.saveStreamingServices.mockReset();
    mocks.hook.saveDefaultDrawSettings.mockReset();
    mocks.hook.saveRemoveFromBowlsOnSoloDraw.mockReset();
    mocks.hook.saveDisplayName.mockReset();
    mocks.hook.saveStreamingServices.mockImplementation(async () => ({ error: null }));
    mocks.hook.saveDefaultDrawSettings.mockImplementation(async () => ({ error: null }));
    mocks.hook.saveRemoveFromBowlsOnSoloDraw.mockImplementation(async () => ({ error: null }));
    mocks.hook.saveDisplayName.mockImplementation(async () => ({ error: null }));
    mocks.deleteMyAccount.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  // Lets the debounced autosave fire and its save promise settle.
  const settleAutosave = async () => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS + 50);
    });
  };

  it("shows loading state while streaming services are loading", () => {
    mocks.hook.loading = true;

    renderSettings();

    expect(screen.getByRole("status", { name: "Loading…" })).toBeInTheDocument();
  });

  it("does not autosave the settings it just finished loading", async () => {
    vi.useFakeTimers();
    mocks.hook.loading = true;

    const { rerender } = renderSettings();

    mocks.hook.loading = false;
    mocks.hook.streamingServices = ["Netflix", "Hulu"];
    rerender(<UserSettings />);
    await settleAutosave();

    expect(mocks.hook.saveStreamingServices).not.toHaveBeenCalled();
    expect(mocks.hook.saveDefaultDrawSettings).not.toHaveBeenCalled();
    expect(mocks.hook.saveDisplayName).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Changes save automatically");
  });

  it("autosaves an edit and reports that it saved", async () => {
    vi.useFakeTimers();

    const { rerender } = renderSettings();

    mocks.hook.streamingServices = ["Netflix"];
    rerender(<UserSettings />);
    await settleAutosave();

    expect(mocks.hook.saveStreamingServices).toHaveBeenCalledWith(["Netflix"]);
    // Draw settings are untouched, so they are not rewritten.
    expect(mocks.hook.saveDefaultDrawSettings).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("All changes saved");
  });

  it("offers automatic removal when drawing for yourself, off, with undo named", () => {
    renderSettings();

    const toggle = screen.getByLabelText("Take it out of my bowls");
    expect(toggle).not.toBeChecked();
    expect(
      screen.getByText(/undo for two hours in watch history/i)
    ).toBeInTheDocument();

    fireEvent.click(toggle);

    expect(mocks.hook.setRemoveFromBowlsOnSoloDraw).toHaveBeenCalledWith(true);
  });

  // It saves to its own column, so turning it on must not rewrite the draw
  // settings or the service list beside it.
  it("autosaves automatic removal on its own", async () => {
    vi.useFakeTimers();

    const { rerender } = renderSettings();

    mocks.hook.removeFromBowlsOnSoloDraw = true;
    rerender(<UserSettings />);
    await settleAutosave();

    expect(mocks.hook.saveRemoveFromBowlsOnSoloDraw).toHaveBeenCalledWith(true);
    expect(mocks.hook.saveDefaultDrawSettings).not.toHaveBeenCalled();
    expect(mocks.hook.saveStreamingServices).not.toHaveBeenCalled();
  });

  it("offers no restaurant bowls switch", () => {
    renderSettings();
    expect(screen.queryByText("Restaurant bowls")).not.toBeInTheDocument();
  });

  it("autosaves the private bowl display name", async () => {
    vi.useFakeTimers();
    const { rerender } = renderSettings();

    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: "Casey" },
    });
    expect(mocks.hook.setDisplayName).toHaveBeenCalledWith("Casey");

    mocks.hook.displayName = "Casey";
    rerender(<UserSettings />);
    await settleAutosave();

    expect(mocks.hook.saveDisplayName).toHaveBeenCalledWith("Casey");
    expect(mocks.hook.saveStreamingServices).not.toHaveBeenCalled();
  });

  it("flushes a pending autosave when the page unmounts", async () => {
    vi.useFakeTimers();

    const { rerender, unmount } = renderSettings();

    mocks.hook.streamingServices = ["Netflix"];
    rerender(<UserSettings />);
    // Leave before the debounce elapses, the way Back does.
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(mocks.hook.saveStreamingServices).toHaveBeenCalledWith(["Netflix"]);
  });

  it("surfaces a failed autosave and saves again on retry", async () => {
    vi.useFakeTimers();
    mocks.hook.saveStreamingServices.mockResolvedValue({ error: new Error("network down") });

    const { rerender } = renderSettings();

    mocks.hook.streamingServices = ["Netflix"];
    rerender(<UserSettings />);
    await settleAutosave();

    expect(screen.getByRole("status")).toHaveTextContent("Couldn't save changes");
    expect(screen.getByRole("alert")).toHaveTextContent("network down");

    mocks.hook.saveStreamingServices.mockResolvedValue({ error: null });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /retry/i }));
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(mocks.hook.saveStreamingServices).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("All changes saved");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("supports search, selection shortcuts, reordering, removal, and back navigation", () => {
    renderSettings();

    fireEvent.change(screen.getByPlaceholderText("Search services..."), {
      target: { value: "crunch" },
    });
    expect(screen.getByLabelText("Crunchyroll")).toBeInTheDocument();
    expect(screen.queryByLabelText("Netflix")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /select all/i }));
    expect(mocks.hook.setStreamingServices).toHaveBeenCalledWith(
      expect.arrayContaining(["Netflix", "Hulu", "Crunchyroll"])
    );

    fireEvent.click(screen.getByRole("button", { name: /clear/i }));
    expect(mocks.hook.setStreamingServices).toHaveBeenCalledWith([]);

    fireEvent.click(screen.getByRole("button", { name: /only major/i }));
    expect(mocks.hook.setStreamingServices).toHaveBeenCalledWith([
      "Netflix",
      "Hulu",
      "Disney+",
      "Prime Video",
      "Max",
      "Apple TV+",
      "Paramount+",
      "Peacock",
    ]);

    // Ranking and picking share one view, so reordering needs no mode switch.
    fireEvent.keyDown(screen.getByRole("button", { name: /^reorder hulu,/i }), { key: "ArrowUp" });
    expect(mocks.hook.setStreamingServices).toHaveBeenCalledWith(["Hulu", "Netflix"]);

    fireEvent.keyDown(screen.getByRole("button", { name: /^reorder netflix,/i }), { key: "ArrowDown" });
    expect(mocks.hook.setStreamingServices).toHaveBeenCalledWith(["Hulu", "Netflix"]);

    fireEvent.click(screen.getByRole("button", { name: /remove netflix/i }));
    expect(mocks.hook.toggleService).toHaveBeenCalledWith("Netflix");

    fireEvent.click(screen.getByLabelText("Crunchyroll"));
    expect(mocks.hook.toggleService).toHaveBeenCalledWith("Crunchyroll");

    fireEvent.click(screen.getByRole("button", { name: /^back$/i }));
    expect(mocks.navigate).toHaveBeenCalledWith(-1);
  });

  it("offers I have it beside the services, so removing it can be undone", () => {
    renderSettings();

    fireEvent.change(screen.getByPlaceholderText("Search services..."), {
      target: { value: "have" },
    });
    fireEvent.click(screen.getByLabelText("I have it"));
    expect(mocks.hook.toggleService).toHaveBeenCalledWith("I have it");

    fireEvent.click(screen.getByRole("button", { name: /select all/i }));
    expect(mocks.hook.setStreamingServices).toHaveBeenCalledWith(
      expect.arrayContaining(["Netflix", "I have it"])
    );
  });

  it("reorders the watch order from the grip and saves the new order", () => {
    mocks.hook.streamingServices = ["Netflix", "Hulu", "Disney+", "Max"];
    renderSettings();

    const ranking = screen.getByRole("list", { name: "Streaming service ranking" });
    fireEvent.keyDown(within(ranking).getByRole("button", { name: /^Reorder Max,/ }), { key: "Home" });
    expect(mocks.hook.setStreamingServices).toHaveBeenLastCalledWith(["Max", "Netflix", "Hulu", "Disney+"]);
  });

  it("summarizes each section in the header and links to it", () => {
    mocks.hook.defaultDrawSettings = {
      ...mocks.hook.defaultDrawSettings,
      prioritizeStreaming: true,
      useStreamingRank: true,
      theaterModeEnabled: true,
      theaterTrailerCount: 2,
    };

    renderSettings();

    const sectionNav = screen.getByRole("navigation", { name: /settings sections/i });
    const links = within(sectionNav).getAllByRole("link");

    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "#profile",
      "#streaming-services",
      "#solo-draw",
      "#playback",
      "#account",
    ]);
    expect(links[0]).toHaveTextContent("Scott");
    expect(links[1]).toHaveTextContent("2 services");
    expect(links[1]).toHaveTextContent("Netflix first");
    expect(links[2]).toHaveTextContent("Copies stay in your bowls");
    expect(links[3]).toHaveTextContent("On for TVs");
    expect(links[4]).toHaveTextContent("owner@example.com");
    expect(screen.queryByRole("heading", { name: "Draw filter defaults" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/default prioritize streaming services/i)).not.toBeInTheDocument();
  });

  // The count moved beside the theater mode switch, where tonight is decided, and
  // it is a per-device override now. Leaving a second control here would write
  // the account value and quietly disagree with every device.
  it("no longer carries a preview count control", () => {
    mocks.hook.defaultDrawSettings = {
      ...mocks.hook.defaultDrawSettings,
      theaterModeEnabled: true,
    };

    renderSettings();

    expect(screen.getByLabelText("Previews first on TV")).toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: "Theater mode preview count" })
    ).not.toBeInTheDocument();
  });

  it("prompts for a service when none are picked", () => {
    mocks.hook.streamingServices = [];

    renderSettings();

    expect(
      screen.getByText(/nothing picked yet\. choose services below/i)
    ).toBeInTheDocument();
  });

  it("scrolls to the streaming section when linked to by hash", () => {
    mocks.locationHash = "#streaming-services";
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;

    renderSettings();

    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("still honours the old playback hash after the section was renamed", () => {
    mocks.locationHash = "#tv-playback";
    const scrolled = [];
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this);
    };

    renderSettings();

    expect(scrolled.map((element) => element.id)).toContain("playback");
  });

  // Reset playback set three account values back to their defaults. Two have
  // since been retired and the third is a checkbox on this page, so the button
  // had nothing left to do that reading the page would not show.
  it("no longer offers a reset for playback", () => {
    renderSettings();

    expect(screen.queryByRole("button", { name: "Reset playback" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Previews first on TV")).toBeInTheDocument();
    expect(screen.getByLabelText("Captions on previews")).toBeInTheDocument();
  });

  it("saves playback edits without sending any draw filter keys", async () => {
    vi.useFakeTimers();
    const { rerender } = renderSettings();
    fireEvent.click(screen.getByLabelText("Previews first on TV"));
    expect(mocks.hook.setDefaultDrawSettings).toHaveBeenCalledWith(
      expect.objectContaining({ theaterModeEnabled: true })
    );
    mocks.hook.defaultDrawSettings = {
      ...mocks.hook.defaultDrawSettings,
      theaterModeEnabled: true,
    };
    rerender(<UserSettings />);
    await settleAutosave();
    expect(mocks.hook.saveDefaultDrawSettings).toHaveBeenCalledExactlyOnceWith({
      theaterModeEnabled: true,
      prerollCaptionsEnabled: false,
    });
    expect(mocks.hook.saveStreamingServices).not.toHaveBeenCalled();
  });

  it("offers any rental store, one store or none, and saves the choice", async () => {
    vi.useFakeTimers();
    mocks.hook.defaultDrawSettings = { ...mocks.hook.defaultDrawSettings, rentFrom: "any" };
    const { rerender } = renderSettings();
    const select = screen.getByLabelText("Rent from");
    expect(select).toHaveValue("any");
    expect(Array.from(select.options).map((option) => option.textContent)).toEqual([
      "Any store", "Apple TV", "Prime Video", "Fandango at Home", "Google Play", "YouTube", "Don't offer rentals",
    ]);

    fireEvent.change(select, { target: { value: "Fandango at Home" } });
    expect(mocks.hook.setDefaultDrawSettings).toHaveBeenCalledWith(
      expect.objectContaining({ rentFrom: "Fandango at Home" })
    );
    mocks.hook.defaultDrawSettings = { ...mocks.hook.defaultDrawSettings, rentFrom: "Fandango at Home" };
    rerender(<UserSettings />);
    await settleAutosave();
    expect(mocks.hook.saveDefaultDrawSettings).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ rentFrom: "Fandango at Home" })
    );
  });

  it("offers captions on previews, off, and saves the choice", async () => {
    vi.useFakeTimers();
    const { rerender } = renderSettings();
    const toggle = screen.getByLabelText("Captions on previews");
    expect(toggle).not.toBeChecked();

    fireEvent.click(toggle);
    expect(mocks.hook.setDefaultDrawSettings).toHaveBeenCalledWith(
      expect.objectContaining({ prerollCaptionsEnabled: true })
    );
    mocks.hook.defaultDrawSettings = {
      ...mocks.hook.defaultDrawSettings,
      prerollCaptionsEnabled: true,
    };
    rerender(<UserSettings />);
    await settleAutosave();
    expect(mocks.hook.saveDefaultDrawSettings).toHaveBeenCalledExactlyOnceWith({
      theaterModeEnabled: false,
      prerollCaptionsEnabled: true,
    });
  });

  it("shows an empty state when search finds no services", () => {
    renderSettings();

    fireEvent.change(screen.getByPlaceholderText("Search services..."), {
      target: { value: "zzz" },
    });

    expect(screen.getByText("No matching services.")).toBeInTheDocument();
  });

  it("requires an explicit confirmation before deleting the account", async () => {
    mocks.deleteMyAccount.mockResolvedValue({ ok: true });
    renderSettings();

    fireEvent.click(screen.getByRole("button", { name: /^delete account$/i }));
    const confirmButton = screen.getByRole("button", { name: /delete account permanently/i });
    expect(confirmButton).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/type delete to confirm/i), {
      target: { value: "DELETE" },
    });
    fireEvent.click(confirmButton);

    await waitFor(() => expect(mocks.deleteMyAccount).toHaveBeenCalledOnce());
    expect(mocks.navigate).toHaveBeenCalledWith("/login", {
      replace: true,
      state: { accountDeleted: true },
    });
  });

  it("opens the delete dialog on its confirmation field and closes it on Escape", () => {
    renderSettings();
    const opener = screen.getByRole("button", { name: /^delete account$/i });

    // jsdom's click does not focus its target the way a real one does, and the
    // restore on close has to have somewhere to go back to.
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByLabelText(/type delete to confirm/i)).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(opener).toHaveFocus();
  });

  it("keeps Tab inside the delete dialog", () => {
    renderSettings();
    fireEvent.click(screen.getByRole("button", { name: /^delete account$/i }));

    const field = screen.getByLabelText(/type delete to confirm/i);
    const cancel = screen.getByRole("button", { name: /^cancel$/i });
    const confirm = screen.getByRole("button", { name: /delete account permanently/i });

    // Forward off the last control wraps to the first, and back off the first
    // wraps to the last -- the confirm button is disabled until DELETE is typed,
    // so the cycle has to be read live rather than fixed when the dialog opened.
    cancel.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(field).toHaveFocus();

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(cancel).toHaveFocus();

    fireEvent.change(field, { target: { value: "DELETE" } });
    expect(confirm).toBeEnabled();
    confirm.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(field).toHaveFocus();
  });

  it("does not let Escape abandon a deletion already in flight", async () => {
    let settle;
    mocks.deleteMyAccount.mockReturnValue(new Promise((resolve) => { settle = resolve; }));
    renderSettings();

    fireEvent.click(screen.getByRole("button", { name: /^delete account$/i }));
    fireEvent.change(screen.getByLabelText(/type delete to confirm/i), {
      target: { value: "DELETE" },
    });
    fireEvent.click(screen.getByRole("button", { name: /delete account permanently/i }));
    await waitFor(() => expect(mocks.deleteMyAccount).toHaveBeenCalledOnce());

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // What holds it open is the in-flight flag, not a dead key: the same press
    // closes the dialog once the request has landed.
    await act(async () => { settle({ ok: false, error: "Nope" }); });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows how to connect an assistant to this deploy, and returns to the row", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    try {
      renderSettings();
      const row = screen.getByRole("button", { name: /connect an assistant/i });
      fireEvent.click(row);

      const sheet = screen.getByRole("dialog", { name: "Connect an assistant" });
      expect(within(sheet).getByRole("link", { name: /open claude's connectors/i }))
        .toHaveAttribute("href", "https://claude.ai/customize/connectors");
      fireEvent.click(within(sheet).getByRole("button", { name: "Copy address" }));
      expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/api/mcp`);
      expect(await within(sheet).findByText("Copied")).toBeInTheDocument();

      fireEvent.keyDown(window, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(row).toHaveFocus();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("gives Muse its whole message and this deploy's client ID", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    vi.stubEnv("VITE_SUPABASE_URL", "https://uubibgnfqjvrjrhgkiuf.supabase.co");
    try {
      renderSettings();
      fireEvent.click(screen.getByRole("button", { name: /connect an assistant/i }));
      const sheet = screen.getByRole("dialog", { name: "Connect an assistant" });
      expect(within(sheet).getByRole("radio", { name: "Claude" })).toBeChecked();
      fireEvent.click(within(sheet).getByRole("radio", { name: "Meta Muse" }));

      expect(within(sheet).queryByRole("button", { name: "Copy address" })).not.toBeInTheDocument();
      fireEvent.click(within(sheet).getByRole("button", { name: "Copy message" }));
      expect(writeText.mock.calls[0][0]).toContain(`MCP server: ${window.location.origin}/api/mcp`);
      fireEvent.click(within(sheet).getByRole("button", { name: "Copy client ID" }));
      expect(writeText).toHaveBeenLastCalledWith("80178c73-3808-464f-8d9b-bd651f21fdcc");
      await within(sheet).findAllByText("Copied");
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it("offers only Claude where Muse has no client", () => {
    vi.stubEnv("VITE_SUPABASE_URL", "http://127.0.0.1:54321");
    try {
      renderSettings();
      fireEvent.click(screen.getByRole("button", { name: /connect an assistant/i }));
      expect(screen.queryByRole("radio", { name: "Meta Muse" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Copy address" })).toBeInTheDocument();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
