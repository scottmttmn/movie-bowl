import { describe, expect, it } from "vitest";
import { readWatchHistoryView, saveWatchHistoryView } from "../watchHistoryView";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => (values.has(key) ? values.get(key) : null),
    setItem: (key, value) => values.set(key, String(value)),
  };
}

describe("watchHistoryView", () => {
  it("opens on the list until the calendar is chosen, then remembers it", () => {
    const storage = memoryStorage();
    expect(readWatchHistoryView(storage)).toBe("list");
    saveWatchHistoryView("calendar", storage);
    expect(readWatchHistoryView(storage)).toBe("calendar");
    saveWatchHistoryView("list", storage);
    expect(readWatchHistoryView(storage)).toBe("list");
  });

  it("falls back to the list when storage throws or holds something else", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readWatchHistoryView(broken)).toBe("list");
    expect(() => saveWatchHistoryView("calendar", broken)).not.toThrow();
    const odd = memoryStorage();
    odd.setItem("movie-bowl:watch-history-view", "grid");
    expect(readWatchHistoryView(odd)).toBe("list");
  });
});
