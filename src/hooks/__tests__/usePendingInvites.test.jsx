import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  state: {
    rows: [],
    releaseQuery: null,
    sessionError: null,
    queryError: null,
    deleteError: null,
    senderRows: [{ user_id: "owner-1", display_name: "Alex" }],
  },
}));

vi.mock("../../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: { user: { email: "user@example.com" } } },
        error: mocks.state.sessionError,
      })),
    },
    rpc: vi.fn(async () => ({ data: mocks.state.senderRows, error: null })),
    from: () => {
      const query = {
        select: () => query,
        is: () => query,
        in: () => query,
        ilike: () => query,
        delete: () => query,
        eq: () => query,
        order: () => new Promise((resolve) => {
          const settle = () => resolve(
            mocks.state.queryError
              ? { data: null, error: mocks.state.queryError }
              : { data: mocks.state.rows, error: null }
          );
          // Held open when a test wants to act while a read is in flight.
          if (mocks.state.holdQuery) mocks.state.releaseQuery = settle;
          else settle();
        }),
        then: (resolve) => Promise.resolve({ data: null, error: mocks.state.deleteError }).then(resolve),
      };
      return query;
    },
  },
}));

vi.mock("../../lib/bowlInvites", () => ({
  acceptBowlInvite: vi.fn(async () => ({ ok: true, bowlId: "bowl-1" })),
}));

import { supabase } from "../../lib/supabase";
import usePendingInvites, { PendingInvitesProvider } from "../usePendingInvites";

const ROW = {
  id: "inv-1",
  bowl_id: "bowl-1",
  invited_email: "user@example.com",
  invited_by: "owner-1",
  created_at: null,
  token: "tok",
};

function renderProvider() {
  return renderHook(() => usePendingInvites(), { wrapper: PendingInvitesProvider });
}

describe("usePendingInvites", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    supabase.auth.getSession.mockClear();
    Object.assign(mocks.state, {
      rows: [ROW],
      releaseQuery: null,
      holdQuery: false,
      sessionError: null,
      queryError: null,
      deleteError: null,
      senderRows: [{ user_id: "owner-1", display_name: "Alex" }],
    });
  });

  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it("adds a display name without exposing the invitation sender email", async () => {
    const { result } = renderProvider();
    await waitFor(() => expect(result.current.invites).toHaveLength(1));

    expect(result.current.invites[0]).toMatchObject({
      invited_by_name: "Alex",
    });
    expect(result.current.invites[0]).not.toHaveProperty("invited_by_email");
  });

  it("names a sender who has not chosen a display name", async () => {
    mocks.state.senderRows = [{ user_id: "owner-1", display_name: null }];
    const { result } = renderProvider();
    await waitFor(() => expect(result.current.invites).toHaveLength(1));

    expect(result.current.invites[0].invited_by_name).toBe("Member NER1");
  });

  it("names a sender the directory did not return", async () => {
    mocks.state.senderRows = [];
    const { result } = renderProvider();
    await waitFor(() => expect(result.current.invites).toHaveLength(1));

    expect(result.current.invites[0].invited_by_name).toBe("Member NER1");
  });

  it("asks for nothing until someone is signed in", async () => {
    renderHook(() => usePendingInvites(), {
      wrapper: ({ children }) => <PendingInvitesProvider enabled={false}>{children}</PendingInvitesProvider>,
    });
    await act(async () => {});
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
  });

  it("holds a place for last visit's invitations only while they load, and only for that account", async () => {
    localStorage.clear();
    const as = (userId) => renderHook(() => usePendingInvites(), {
      wrapper: ({ children }) => <PendingInvitesProvider userId={userId}>{children}</PendingInvitesProvider>,
    });
    const first = as("u1");
    await waitFor(() => expect(first.result.current.invites).toHaveLength(1));
    first.unmount();

    mocks.state.holdQuery = true;
    expect(as("u2").result.current.heldInviteCount).toBe(0);
    const { result } = as("u1");
    expect(result.current).toMatchObject({ heldInviteCount: 1, pendingInviteCount: 0, invites: [] });
    await waitFor(() => expect(mocks.state.releaseQuery).toBeTypeOf("function"));
    mocks.state.rows = [];
    await act(async () => { mocks.state.releaseQuery(); });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.heldInviteCount).toBe(0);
  });

  it("does not let a read that started earlier resurrect an accepted invite", async () => {
    mocks.state.holdQuery = true;
    const { result } = renderProvider();
    await waitFor(() => expect(mocks.state.releaseQuery).toBeTruthy());

    await act(async () => { await result.current.acceptInvite({ id: "inv-1", token: "tok" }); });
    expect(result.current.invites).toHaveLength(0);

    // The in-flight read carries a list from before the acceptance.
    await act(async () => { mocks.state.releaseQuery(); await Promise.resolve(); await Promise.resolve(); });

    expect(result.current.invites).toHaveLength(0);
    expect(result.current.isLoading).toBe(false);
  });

  it("does not let a read that started earlier resurrect a declined invite", async () => {
    mocks.state.holdQuery = true;
    const { result } = renderProvider();
    await waitFor(() => expect(mocks.state.releaseQuery).toBeTruthy());

    await act(async () => { await result.current.declineInvite({ id: "inv-1" }); });
    expect(result.current.invites).toHaveLength(0);

    await act(async () => { mocks.state.releaseQuery(); await Promise.resolve(); await Promise.resolve(); });

    expect(result.current.invites).toHaveLength(0);
    expect(result.current.isLoading).toBe(false);
  });

  it("keeps the last good inbox when a session read fails", async () => {
    const { result } = renderProvider();
    await waitFor(() => expect(result.current.invites).toHaveLength(1));

    mocks.state.sessionError = { message: "session refresh failed" };
    await act(async () => { await result.current.reloadInvites(); });

    expect(result.current.invites).toHaveLength(1);
    expect(result.current.pendingInviteCount).toBe(1);
    expect(result.current.error).toBe("Could not check for invitations. Try again.");
  });

  it("keeps the last good inbox when the query fails", async () => {
    const { result } = renderProvider();
    await waitFor(() => expect(result.current.invites).toHaveLength(1));

    mocks.state.queryError = { message: "network" };
    await act(async () => { await result.current.reloadInvites(); });

    expect(result.current.invites).toHaveLength(1);
    expect(result.current.error).toBe("Could not check for invitations. Try again.");
  });
});
