import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import WatchedItSheet from "../WatchedItSheet";
import WatchedItNotice from "../WatchedItNotice";

const movie = { id: "m1", title: "Paris, Texas" };
const people = [
  { key: "user:u1", name: "Scott", initial: "S", isYou: true },
  { key: "user:u2", name: "Robin", initial: "R", isYou: false },
];

function renderSheet(props = {}) {
  const onSave = props.onSave || vi.fn(async () => ({ ok: true }));
  render(<WatchedItSheet movie={movie} people={people} bowlName="Friday" onClose={vi.fn()} {...props} onSave={onSave} />);
  return onSave;
}
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Watched it" }));

describe("WatchedItSheet", () => {
  it("starts with just you, on your own history", async () => {
    const onSave = renderSheet();
    expect(screen.getByRole("button", { name: "Robin watched it" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("status")).toHaveTextContent("Moves to your Watch History");
    submit();
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ withUserIds: [], rating: null })));
  });

  it("moves to the bowl's Watched once someone else is lit", async () => {
    const onSave = renderSheet();
    fireEvent.click(screen.getByRole("button", { name: "Robin watched it" }));
    expect(screen.getByRole("status")).toHaveTextContent("Moves to Friday's Watched");
    fireEvent.click(screen.getByRole("button", { name: "Like" }));
    fireEvent.change(screen.getByLabelText("Watched on"), { target: { value: "2026-01-02" } });
    submit();
    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ withUserIds: ["u2"], rating: 1, watchedOn: "2026-01-02" })));
  });

  it("keeps one request id for a retry, and a new one for new choices", async () => {
    const onSave = renderSheet({ onSave: vi.fn(async () => ({ ok: false, message: "Nope" })) });
    for (const count of [1, 2]) {
      submit();
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(count));
      expect(await screen.findByRole("alert")).toHaveTextContent("Nope");
    }
    fireEvent.click(screen.getByRole("button", { name: "Robin watched it" }));
    submit();
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(3));
    const [first, second, third] = onSave.mock.calls.map(([choices]) => choices.requestId);
    expect(second).toBe(first);
    expect(third).not.toBe(first);
  });

  it("waits for the people rather than answer for them", () => {
    renderSheet({ people: [], isLoadingPeople: true, peopleCount: 2 });
    expect(screen.getByTestId("watched-it-faces-loading").children).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Watched it" })).toBeDisabled();
  });

  it("asks nothing about people in a bowl of one", () => {
    renderSheet({ people: people.slice(0, 1) });
    expect(screen.queryByRole("group", { name: "Who watched it" })).toBeNull();
  });
});

describe("WatchedItNotice", () => {
  it("offers undo, and a failure in its place", () => {
    const onUndo = vi.fn();
    const { rerender } = render(<WatchedItNotice title="Heat" onUndo={onUndo} onDismiss={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Watched Heat");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledOnce();
    rerender(<WatchedItNotice title="Heat" error="Could not undo" onUndo={onUndo} onDismiss={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not undo");
  });
});
