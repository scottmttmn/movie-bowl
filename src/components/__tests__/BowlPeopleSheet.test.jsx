import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BowlPeopleSheet from "../BowlPeopleSheet";
import { BowlKindProvider } from "../../context/BowlKindContext";

const ROWS = [
  { key: "user:u1", name: "Alex", initial: "A", count: 2, isOwner: true, isYou: true, isLeftOut: false },
  { key: "user:u2", name: "Sam", initial: "S", count: 0, isOwner: false, isYou: false, isLeftOut: true },
];
const INVITES = [{ id: "i1", invited_email: "jo@example.com" }];

function renderSheet(props = {}) {
  const handlers = { onClose: vi.fn(), onInvite: vi.fn() };
  render(<BowlPeopleSheet rows={ROWS} invites={INVITES} memberCount={2} {...handlers} {...props} />);
  return handlers;
}

describe("BowlPeopleSheet", () => {
  afterEach(cleanup);

  it("gives the owner pending invitations and the way to invite more", () => {
    const { onInvite } = renderSheet({ isOwner: true });

    expect(screen.getByRole("dialog")).toHaveTextContent(/^2/);
    expect(screen.getByRole("listitem", { name: "Alex (you), owner: 2 movies in the draw" })).toBeInTheDocument();
    expect(screen.getByText("jo@example.com")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Invite people" }));
    expect(onInvite).toHaveBeenCalled();
  });

  it("counts each person's slips in slips in an anything bowl", () => {
    const countMark = () => [...screen.getByRole("listitem", { name: /^Alex/ }).querySelectorAll("svg")].at(-1).innerHTML;
    renderSheet({ isOwner: false });
    const movieMark = countMark();
    cleanup();
    render(
      <BowlKindProvider value="anything">
        <BowlPeopleSheet rows={ROWS} invites={[]} memberCount={2} onClose={vi.fn()} onInvite={vi.fn()} />
      </BowlKindProvider>
    );
    expect(countMark()).not.toBe(movieMark);
  });

  it("shows a member the people but not the invitations, which only the owner can send", () => {
    renderSheet({ isOwner: false });

    expect(screen.getByRole("listitem", { name: "Sam: 0 movies in the draw" })).toBeInTheDocument();
    expect(screen.queryByText("jo@example.com")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Invite people" })).not.toBeInTheDocument();
  });

  it("dims the person the filters left out and counts who is still in the draw", () => {
    renderSheet({ showLeftOut: true, reach: { totalCount: 2, reachedCount: 1 } });

    expect(screen.getByRole("heading")).toHaveTextContent("1/2 people have a movie in tonight's draw");
    const sam = screen.getByRole("listitem", { name: "Sam: 0 movies in the draw, left out by tonight's filters" });
    expect(sam).toHaveAttribute("data-left-out", "true");
    expect(screen.getByRole("listitem", { name: /^Alex/ })).not.toHaveAttribute("data-left-out");
  });

  it("does not mark anyone left out where the draw does not pick people", () => {
    renderSheet({ showLeftOut: false, reach: { totalCount: 2, reachedCount: 1 } });

    expect(screen.getByRole("heading")).toHaveTextContent(/^2/);
    expect(within(screen.getByRole("list")).getByRole("listitem", { name: "Sam: 0 movies in the draw" }))
      .not.toHaveAttribute("data-left-out");
  });

  it("lists a rotation bowl in turn order and marks whoever is up next with the rotation slip", () => {
    const rows = [...ROWS, { key: "guest:gil", name: "Gil", initial: "G", count: 1, isOwner: false, isYou: false, isLeftOut: false }];
    renderSheet({ rows, turns: new Map([["guest:gil", 0], ["user:u1", 1]]) });

    expect(screen.getAllByRole("listitem").map((item) => item.getAttribute("aria-label"))).toEqual([
      "Gil, up next: 1 movie in the draw",
      "Alex (you), owner: 2 movies in the draw",
      "Sam: 0 movies in the draw",
    ]);
    const gil = screen.getByRole("listitem", { name: /^Gil/ });
    expect(gil).toHaveAttribute("data-up-next", "true");
    expect(gil.querySelector('[data-method="rotation"]')).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: /^Alex/ }).querySelector('[data-method="rotation"]')).toBeNull();
  });

  it("marks everyone tied for the next turn, since chance decides between them", () => {
    renderSheet({ turns: new Map([["user:u1", 0], ["user:u2", 0]]) });

    expect(screen.getAllByRole("listitem").filter((item) => item.dataset.upNext === "true")).toHaveLength(2);
  });

  it("waits for the turn order instead of reshuffling the list when it lands", () => {
    renderSheet({ status: "ready", isOrderPending: true });

    expect(screen.getByRole("list")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByRole("listitem", { name: /^Alex/ })).not.toBeInTheDocument();
  });

  it("takes focus, keeps it, closes on Escape and hands focus back", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const handlers = { onClose: vi.fn(), onInvite: vi.fn() };
    const { rerender } = render(<BowlPeopleSheet rows={ROWS} invites={INVITES} memberCount={2} isOwner {...handlers} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(handlers.onClose).toHaveBeenCalledTimes(1);

    rerender(<div />);
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("leaves the counts off until the filters' pool is known", () => {
    renderSheet({ showCounts: false, showLeftOut: true, reach: null });

    const alex = screen.getByRole("listitem", { name: "Alex (you), owner" });
    expect(within(alex).queryByText("2")).not.toBeInTheDocument();
  });

  it("says so when the people cannot be read, and still closes", () => {
    const { onClose } = renderSheet({ rows: [], status: "error" });

    expect(screen.getByText(/couldn't load who is in this bowl/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  describe("choosing who's here", () => {
    const MEMBERS = [
      { key: "user:u1", name: "Alex", initial: "A", count: 2, isOwner: true, isYou: true, isMember: true },
      { key: "user:u2", name: "Sam", initial: "S", count: 3, isOwner: false, isYou: false, isMember: true },
      { key: "guest:jo", name: "Jo", initial: "J", count: 1, isOwner: false, isYou: false, isMember: false },
    ];

    it("checks members in and out, and leaves link guests in the draw", () => {
      const onToggleHere = vi.fn();
      renderSheet({ rows: MEMBERS, memberCount: 2, onToggleHere, awayKeys: ["user:u2"] });

      expect(screen.getByRole("button", { name: "Alex (you) is here" })).toHaveAttribute("aria-pressed", "true");
      const sam = screen.getByRole("button", { name: "Sam is here" });
      expect(sam).toHaveAttribute("aria-pressed", "false");
      expect(screen.getByRole("listitem", { name: "Sam: not here tonight" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Jo is here/ })).toBeNull();
      expect(screen.getByRole("dialog")).toHaveTextContent("1/2");

      fireEvent.click(sam);
      expect(onToggleHere).toHaveBeenCalledWith("user:u2");
    });

    it("ends in Draw when opened from the draw button, and offers not to ask again", () => {
      const onDraw = vi.fn();
      const onSkipAskChange = vi.fn();
      renderSheet({ rows: MEMBERS, memberCount: 2, isOwner: true, mode: "draw", onToggleHere: vi.fn(), onDraw, onSkipAskChange });

      // Not the place to invite anyone: the draw is waiting.
      expect(screen.queryByRole("button", { name: "Invite people" })).toBeNull();
      fireEvent.click(screen.getByRole("checkbox", { name: "Don't ask again" }));
      expect(onSkipAskChange).toHaveBeenCalledWith(true);
      fireEvent.click(screen.getByRole("button", { name: "Draw" }));
      expect(onDraw).toHaveBeenCalled();
    });

    it("turns into a draw for yourself, or none at all", () => {
      const { rerender } = render(
        <BowlPeopleSheet rows={MEMBERS} memberCount={2} mode="draw" onToggleHere={vi.fn()} onDraw={vi.fn()} onClose={vi.fn()} drawsForMyself />
      );
      expect(screen.getByRole("button", { name: "Draw for myself" })).toBeEnabled();
      rerender(<BowlPeopleSheet rows={MEMBERS} memberCount={2} mode="draw" onToggleHere={vi.fn()} onDraw={vi.fn()} onClose={vi.fn()} canDraw={false} />);
      expect(screen.getByRole("button", { name: "Draw" })).toBeDisabled();
    });
  });

  describe("friends visiting tonight", () => {
    const ROOM = [
      { key: "user:u1", name: "Alex", initial: "A", count: 2, isOwner: true, isYou: true, isMember: true },
      { key: "user:sam", name: "Sam", initial: "S", count: 4, isOwner: false, isYou: false, isMixGuest: true },
    ];

    it("marks a friend with the little bowl, counts them, and lets them sit a draw out", () => {
      const onToggleHere = vi.fn();
      renderSheet({ rows: ROOM, memberCount: 1, onToggleHere, awayKeys: [] });

      expect(screen.getByRole("dialog")).toHaveTextContent(/^2/);
      const sam = screen.getByRole("listitem", { name: /^Sam, visiting tonight/ });
      expect(within(sam).getByTestId("friend-badge")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Sam is here" }));
      expect(onToggleHere).toHaveBeenCalledWith("user:sam");
    });

    it("shows the code in place of the list's footer, and Back returns to it", async () => {
      const getLink = vi.fn().mockResolvedValue({ token: "tok" });
      const setWatching = vi.fn();
      renderSheet({ rows: ROOM, memberCount: 1, isOwner: true, mix: { getLink, setWatching } });

      fireEvent.click(screen.getByRole("button", { name: "Friends" }));
      expect(await screen.findByText("Scan to bring your movies")).toBeInTheDocument();
      expect(getLink).toHaveBeenCalled();
      expect(setWatching).toHaveBeenCalledWith(true);
      expect(screen.queryByRole("button", { name: "Invite people" })).toBeNull();
      expect(screen.getByRole("button", { name: "Share link" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByRole("button", { name: "Invite people" })).toBeInTheDocument();
      expect(setWatching).toHaveBeenLastCalledWith(false);
    });

    it("says how many were skipped and lets the switch turn it off", () => {
      const onChange = vi.fn();
      renderSheet({ rows: ROOM, memberCount: 1, mode: "draw", skipSeen: { on: true, count: 6, onChange } });
      const toggle = screen.getByRole("switch", { name: "Skip seen in the past year, 6 skipped" });
      expect(toggle).toBeChecked();
      fireEvent.click(toggle);
      expect(onChange).toHaveBeenCalledWith(false);
      cleanup();
      renderSheet({ rows: ROOM, memberCount: 1, mode: "draw" });
      expect(screen.queryByRole("switch")).toBeNull();
    });

    it("offers another try when it could not check", () => {
      const onRetry = vi.fn();
      renderSheet({ rows: ROOM, memberCount: 1, skipSeen: { on: true, count: null, failed: true, onChange: vi.fn(), onRetry } });
      fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Try again" }));
      expect(onRetry).toHaveBeenCalled();
    });

    it("gives the owner a code to join beside Invite people, but not while drawing", async () => {
      const joinCode = { getCode: vi.fn().mockResolvedValue({ token: "tok", secondsLeft: 600 }), setWatching: vi.fn() };
      renderSheet({ rows: ROOM, memberCount: 1, isOwner: true, joinCode });
      fireEvent.click(screen.getByRole("button", { name: "Show a code to join this bowl" }));
      expect(await screen.findByRole("timer")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Invite people" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByRole("button", { name: "Invite people" })).toBeInTheDocument();
      cleanup();
      renderSheet({ rows: ROOM, memberCount: 1, isOwner: true, joinCode, mode: "draw" });
      expect(screen.queryByRole("button", { name: "Show a code to join this bowl" })).toBeNull();
      cleanup();
      renderSheet({ rows: ROOM, memberCount: 1, isOwner: false, joinCode: null });
      expect(screen.queryByRole("button", { name: "Show a code to join this bowl" })).toBeNull();
    });

    it("offers no code where the sheet has no mix to show", () => {
      renderSheet({ rows: ROOM, memberCount: 1 });
      expect(screen.queryByRole("button", { name: "Friends" })).toBeNull();
    });
  });
});
