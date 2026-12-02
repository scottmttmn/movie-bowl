import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CreateBowlModal from "../CreateBowlModal";

describe("CreateBowlModal", () => {
  afterEach(() => {
    cleanup();
  });

  it("does not render when closed", () => {
    render(
      <CreateBowlModal
        isOpen={false}
        bowlName=""
        inviteEmails=""
        onChangeBowlName={vi.fn()}
        onChangeInviteEmails={vi.fn()}
        onCreate={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.queryByText("Create New Bowl")).not.toBeInTheDocument();
  });

  it("renders values and forwards field changes", () => {
    const onChangeBowlName = vi.fn();
    const onChangeInviteEmails = vi.fn();

    render(
      <CreateBowlModal
        isOpen
        bowlName="Friday Bowl"
        inviteEmails="friend@example.com"
        onChangeBowlName={onChangeBowlName}
        onChangeInviteEmails={onChangeInviteEmails}
        onCreate={vi.fn()}
        onClose={vi.fn()}
      />
    );

    fireEvent.change(screen.getByPlaceholderText("Bowl Name"), { target: { value: "Weekend Bowl" } });
    fireEvent.change(screen.getByLabelText(/invite emails \(optional\)/i), { target: { value: "a@example.com" } });

    expect(onChangeBowlName).toHaveBeenCalledWith("Weekend Bowl");
    expect(onChangeInviteEmails).toHaveBeenCalledWith("a@example.com");
  });

  it("renders creation errors inside the dialog", () => {
    render(
      <CreateBowlModal
        isOpen
        bowlName="Friday Bowl"
        inviteEmails="friend@"
        errorMessage="Invalid email(s): friend@"
        onChangeBowlName={vi.fn()}
        onChangeInviteEmails={vi.fn()}
        onCreate={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Invalid email(s): friend@");
  });

  it("calls create on button click and enter key, and cancel on close", () => {
    const onCreate = vi.fn();
    const onClose = vi.fn();

    render(
      <CreateBowlModal
        isOpen
        bowlName="Friday Bowl"
        inviteEmails=""
        onChangeBowlName={vi.fn()}
        onChangeInviteEmails={vi.fn()}
        onCreate={onCreate}
        onClose={onClose}
      />
    );

    fireEvent.keyDown(screen.getByPlaceholderText("Bowl Name"), { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: /^create$/i }));
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(onCreate).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("locks the form while creation is pending", () => {
    const onCreate = vi.fn();
    const onClose = vi.fn();

    render(
      <CreateBowlModal
        isOpen
        isCreating
        bowlName="Friday Bowl"
        inviteEmails=""
        onChangeBowlName={vi.fn()}
        onChangeInviteEmails={vi.fn()}
        onCreate={onCreate}
        onClose={onClose}
      />
    );

    const nameInput = screen.getByPlaceholderText("Bowl Name");
    const inviteInput = screen.getByLabelText(/invite emails \(optional\)/i);
    fireEvent.keyDown(nameInput, { key: "Enter" });
    fireEvent.click(screen.getByRole("button", { name: /creating/i }));
    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(nameInput).toBeDisabled();
    expect(inviteInput).toBeDisabled();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /creating/i })).toBeDisabled();
    expect(onCreate).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("offers movies and anything to everyone, and restaurants only to an account with them on", () => {
    const props = {
      isOpen: true,
      bowlName: "",
      inviteEmails: "",
      onChangeBowlName: vi.fn(),
      onChangeInviteEmails: vi.fn(),
      onCreate: vi.fn(),
      onClose: vi.fn(),
    };
    const onChangeKind = vi.fn();
    const { rerender } = render(<CreateBowlModal {...props} kind="movies" onChangeKind={onChangeKind} />);
    expect(screen.getByRole("radio", { name: "Movies" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("radio", { name: "Restaurants" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Anything" }));
    expect(onChangeKind).toHaveBeenCalledWith("anything");
    // The emoji only matters once the bowl is an anything bowl.
    expect(screen.queryByRole("radiogroup", { name: "Bowl emoji" })).not.toBeInTheDocument();

    rerender(<CreateBowlModal {...props} offerKinds kind="movies" onChangeKind={onChangeKind} />);
    fireEvent.click(screen.getByRole("radio", { name: "Restaurants" }));
    expect(onChangeKind).toHaveBeenCalledWith("restaurants");
  });

  it("lets an anything bowl pick its emoji", () => {
    const onChangeEmoji = vi.fn();
    render(
      <CreateBowlModal
        isOpen
        bowlName="Date Ideas"
        inviteEmails=""
        onChangeBowlName={vi.fn()}
        onChangeInviteEmails={vi.fn()}
        onCreate={vi.fn()}
        onClose={vi.fn()}
        kind="anything"
        emoji={"\u{1F4A1}"}
        onChangeEmoji={onChangeEmoji}
      />
    );
    const emoji = screen.getByRole("radiogroup", { name: "Bowl emoji" });
    expect(within(emoji).getAllByRole("radio")).toHaveLength(8);
    expect(within(emoji).getByRole("radio", { name: "\u{1F4A1}" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(within(emoji).getByRole("radio", { name: "\u{1F3B2}" }));
    expect(onChangeEmoji).toHaveBeenCalledWith("\u{1F3B2}");
  });
});
