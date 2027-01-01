import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/supabase", () => ({ supabase: {} }));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn(async (url) => `data:image/png,${url}`) } }));

import BowlJoinCode from "../BowlJoinCode";

const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("BowlJoinCode", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("counts a code down and shows the next one when it runs out", async () => {
    const getCode = vi.fn()
      .mockResolvedValueOnce({ token: "one", secondsLeft: 600 })
      .mockResolvedValueOnce({ token: "two", secondsLeft: 600 });
    render(<BowlJoinCode getCode={getCode} onDone={vi.fn()} />);
    await settle();
    expect(screen.getByRole("img", { name: "Code to join this bowl" }).getAttribute("src")).toContain("/join/one");
    expect(screen.getByRole("timer")).toHaveTextContent("10:00");

    await settle(2000);
    expect(screen.getByRole("timer")).toHaveTextContent("9:58");
    expect(getCode).toHaveBeenCalledTimes(1);

    await settle(598000);
    expect(getCode).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("img", { name: "Code to join this bowl" }).getAttribute("src")).toContain("/join/two");
    expect(screen.getByRole("timer")).toHaveTextContent("10:00");
  });

  it("listens while it is up and goes back to the list when someone joins", async () => {
    const onDone = vi.fn();
    const setWatching = vi.fn();
    const getCode = vi.fn().mockResolvedValue({ token: "one", secondsLeft: 600 });
    const props = { getCode, setWatching, onDone };
    const { rerender, unmount } = render(<BowlJoinCode {...props} memberCount={2} />);
    await settle();
    expect(setWatching).toHaveBeenLastCalledWith(true);
    expect(onDone).not.toHaveBeenCalled();

    rerender(<BowlJoinCode {...props} memberCount={3} />);
    expect(onDone).toHaveBeenCalled();
    unmount();
    expect(setWatching).toHaveBeenLastCalledWith(false);
  });

  it("says so when no code could be made", async () => {
    render(<BowlJoinCode getCode={vi.fn().mockResolvedValue({ token: null, secondsLeft: 0 })} onDone={vi.fn()} />);
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't make a code");
    expect(screen.getByRole("button", { name: "Share link" })).toBeDisabled();
  });
});
