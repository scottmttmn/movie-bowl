import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const state = { channels: [] };
  const makeChannel = (topic, options) => {
    const handlers = { presence: [], broadcast: [] };
    const channel = {
      topic,
      options,
      presence: {},
      tracked: [],
      sent: [],
      on: vi.fn((type, filter, handler) => {
        handlers[type].push({ filter, handler });
        return channel;
      }),
      subscribe: vi.fn((callback) => {
        channel.statusCallback = callback;
        return channel;
      }),
      track: vi.fn((meta) => channel.tracked.push(meta)),
      untrack: vi.fn(() => channel.tracked.push(null)),
      send: vi.fn((message) => {
        channel.sent.push(message);
        return Promise.resolve("ok");
      }),
      presenceState: () => channel.presence,
      emitPresence(next) {
        channel.presence = next;
        handlers.presence.forEach(({ handler }) => handler());
      },
      emitDraw(payload) {
        handlers.broadcast.forEach(({ filter, handler }) => {
          if (filter.event === "draw") handler({ payload });
        });
      },
    };
    return channel;
  };
  return {
    state,
    supabase: {
      channel: vi.fn((topic, options) => {
        const channel = makeChannel(topic, options);
        state.channels.push(channel);
        return channel;
      }),
      removeChannel: vi.fn(),
    },
  };
});

vi.mock("../../lib/supabase", () => ({ supabase: mocks.supabase }));

import useBowlLiveDraw from "../useBowlLiveDraw";
import { buildLiveDraw } from "../../utils/liveDraw";

const latest = () => mocks.state.channels.at(-1);

describe("useBowlLiveDraw", () => {
  beforeEach(() => {
    mocks.state.channels = [];
    mocks.supabase.channel.mockClear();
    mocks.supabase.removeChannel.mockClear();
  });
  afterEach(cleanup);

  it("joins the bowl's private channel and leaves it with the bowl", () => {
    const { rerender, unmount } = renderHook((props) => useBowlLiveDraw(props), {
      initialProps: { bowlId: "b1" },
    });
    expect(latest().topic).toBe("bowl-live:b1");
    expect(latest().options).toEqual({ config: { private: true, broadcast: { self: false } } });

    const first = latest();
    rerender({ bowlId: "b2" });
    expect(mocks.supabase.removeChannel).toHaveBeenCalledWith(first);
    expect(latest().topic).toBe("bowl-live:b2");

    unmount();
    expect(mocks.supabase.removeChannel).toHaveBeenCalledTimes(2);
  });

  it("lights up on a phone only while a television is listening", () => {
    const { result } = renderHook(() => useBowlLiveDraw({ bowlId: "b1" }));
    act(() => latest().statusCallback("SUBSCRIBED"));
    expect(result.current.televisionPresent).toBe(false);

    act(() => latest().emitPresence({ k1: [{ surface: "tv" }] }));
    expect(result.current.televisionPresent).toBe(true);

    act(() => latest().emitPresence({}));
    expect(result.current.televisionPresent).toBe(false);
  });

  it("goes dark when the channel fails, and does not track from a phone", () => {
    const { result } = renderHook(() => useBowlLiveDraw({ bowlId: "b1" }));
    act(() => latest().statusCallback("SUBSCRIBED"));
    act(() => latest().emitPresence({ k1: [{ surface: "tv" }] }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    act(() => latest().statusCallback("CHANNEL_ERROR", new Error("denied")));
    expect(result.current.televisionPresent).toBe(false);
    expect(latest().track).not.toHaveBeenCalled();
  });

  it("takes a television back on the channel when Realtime rejoins it after a sleep", () => {
    const onDraw = vi.fn();
    renderHook(() => useBowlLiveDraw({ bowlId: "b1", surface: "tv", onDraw }));
    const channel = latest();
    act(() => channel.statusCallback("SUBSCRIBED"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Waking from sleep: the socket is gone, and the first rejoin still carries
    // the token that expired overnight. realtime-js retries the same channel
    // once the session refreshes, and reports SUBSCRIBED through this callback.
    act(() => channel.statusCallback("CHANNEL_ERROR", new Error("socket closed: 1006")));
    act(() => channel.statusCallback("CHANNEL_ERROR", new Error("InvalidJWTToken: Token has expired 27119 seconds ago")));
    act(() => channel.statusCallback("SUBSCRIBED"));

    expect(mocks.state.channels).toEqual([channel]);
    expect(channel.tracked).toEqual([{ surface: "tv" }, { surface: "tv" }]);
    const draw = buildLiveDraw({ bowlMovieId: "m1", title: "Heat" });
    act(() => channel.emitDraw(draw));
    expect(onDraw).toHaveBeenCalledTimes(1);
  });

  it("has a television say it is listening only while it can pick a draw up", () => {
    const { rerender, result } = renderHook((props) => useBowlLiveDraw(props), {
      initialProps: { bowlId: "b1", surface: "tv", available: true },
    });
    act(() => latest().statusCallback("SUBSCRIBED"));
    expect(latest().tracked).toEqual([{ surface: "tv" }]);

    rerender({ bowlId: "b1", surface: "tv", available: false });
    expect(latest().untrack).toHaveBeenCalledTimes(1);
    rerender({ bowlId: "b1", surface: "tv", available: true });
    expect(latest().tracked).toEqual([{ surface: "tv" }, null, { surface: "tv" }]);

    // A television never counts itself as one to play on.
    act(() => latest().emitPresence({ k1: [{ surface: "tv" }] }));
    expect(result.current.televisionPresent).toBe(false);
  });

  it("has a television leave the bowl while nobody can see it", () => {
    const setVisibility = (value) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
      act(() => document.dispatchEvent(new Event("visibilitychange")));
    };
    try {
      renderHook(() => useBowlLiveDraw({ bowlId: "b1", surface: "tv", available: true }));
      act(() => latest().statusCallback("SUBSCRIBED"));
      expect(latest().tracked).toEqual([{ surface: "tv" }]);

      // Home on the remote, or the box asleep: the socket stays open.
      setVisibility("hidden");
      expect(latest().tracked).toEqual([{ surface: "tv" }, null]);

      setVisibility("visible");
      expect(latest().tracked).toEqual([{ surface: "tv" }, null, { surface: "tv" }]);
    } finally {
      delete document.visibilityState;
    }
  });

  it("does not have a hidden television join as listening", () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    try {
      renderHook(() => useBowlLiveDraw({ bowlId: "b1", surface: "tv", available: true }));
      act(() => latest().statusCallback("SUBSCRIBED"));
      expect(latest().track).not.toHaveBeenCalled();
    } finally {
      delete document.visibilityState;
    }
  });

  it("hands on draws it can read and sends its own once joined", async () => {
    const onDraw = vi.fn();
    const { result } = renderHook(() => useBowlLiveDraw({ bowlId: "b1", onDraw }));
    const draw = buildLiveDraw({ bowlMovieId: "m1", title: "Heat", methodId: "title_first", drawnBy: "Robin" });

    // Not joined yet: nothing goes out.
    act(() => result.current.announceDraw(draw, "b1"));
    expect(latest().send).not.toHaveBeenCalled();

    act(() => latest().statusCallback("SUBSCRIBED"));
    await act(async () => result.current.announceDraw(draw, "b1"));
    expect(latest().sent).toEqual([{ type: "broadcast", event: "draw", payload: draw }]);

    act(() => latest().emitDraw(draw));
    act(() => latest().emitDraw({ v: 99, bowlMovieId: "m2" }));
    expect(onDraw).toHaveBeenCalledTimes(1);
    expect(onDraw).toHaveBeenCalledWith(expect.objectContaining({ bowlMovieId: "m1", drawnBy: "Robin" }));
  });

  it("lets a channel it has left change nothing on the one that replaced it", async () => {
    const onDraw = vi.fn();
    const { rerender, result } = renderHook((props) => useBowlLiveDraw(props), {
      initialProps: { bowlId: "b1", onDraw },
    });
    const first = latest();
    rerender({ bowlId: "b2", onDraw });
    const second = latest();
    act(() => second.statusCallback("SUBSCRIBED"));

    act(() => first.statusCallback("CLOSED"));
    act(() => first.emitPresence({ k1: [{ surface: "tv" }] }));
    act(() => first.emitDraw(buildLiveDraw({ bowlMovieId: "m1", title: "Heat" })));
    expect(result.current.televisionPresent).toBe(false);
    expect(onDraw).not.toHaveBeenCalled();

    const draw = buildLiveDraw({ bowlMovieId: "m2", title: "Alien" });
    await act(async () => result.current.announceDraw(draw, "b2"));
    expect(second.sent).toEqual([{ type: "broadcast", event: "draw", payload: draw }]);
  });

  it("keeps a draw from one bowl off the channel of the bowl the screen moved to", async () => {
    const { rerender, result } = renderHook((props) => useBowlLiveDraw(props), {
      initialProps: { bowlId: "b1" },
    });
    rerender({ bowlId: "b2" });
    act(() => latest().statusCallback("SUBSCRIBED"));

    const draw = buildLiveDraw({ bowlMovieId: "m1", title: "Heat" });
    await act(async () => result.current.announceDraw(draw, "b1"));
    await act(async () => result.current.announceDraw(draw));
    expect(latest().send).not.toHaveBeenCalled();
  });

  it("stops promising the television once its own channel closes", () => {
    const { result } = renderHook(() => useBowlLiveDraw({ bowlId: "b1" }));
    act(() => latest().statusCallback("SUBSCRIBED"));
    act(() => latest().emitPresence({ k1: [{ surface: "tv" }] }));
    expect(result.current.televisionPresent).toBe(true);

    act(() => latest().statusCallback("CLOSED"));
    expect(result.current.televisionPresent).toBe(false);
  });
});
