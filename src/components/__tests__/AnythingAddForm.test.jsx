import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AnythingAddForm from "../AnythingAddForm";

afterEach(cleanup);

const renderForm = (props = {}) => {
  const onSubmit = vi.fn(async () => ({ ok: true }));
  render(
    <AnythingAddForm
      bowlId="bowl-1"
      bowlName="Date Ideas"
      loadTags={() => ["Out", "At home"]}
      onSubmit={onSubmit}
      {...props}
    />
  );
  return onSubmit;
};

describe("AnythingAddForm", () => {
  it("adds a slip with one of the bowl's tags, a link and a reason", async () => {
    const onSubmit = renderForm();
    fireEvent.change(screen.getByLabelText("What's on the slip"), { target: { value: " Pottery class " } });
    fireEvent.click(screen.getByRole("radio", { name: "Out" }));
    fireEvent.change(screen.getByLabelText("Link (optional)"), { target: { value: "claywork.example/night" } });
    fireEvent.change(screen.getByLabelText("Why it's in the bowl (optional)"), { target: { value: "Saw it at the library" } });
    fireEvent.click(screen.getByRole("button", { name: "Add to Date Ideas" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({
      title: "Pottery class",
      cuisine: "Out",
      link: "https://claywork.example/night",
      note: "Saw it at the library",
      isCustomEntry: true,
    }));
    // Cleared for the next slip.
    await waitFor(() => expect(screen.getByLabelText("What's on the slip")).toHaveValue(""));
    expect(screen.getByRole("radio", { name: "Out" })).toHaveAttribute("aria-checked", "false");
  });

  it("offers the bowl's tags in order, and keeps a new one for the next slip", async () => {
    const onSubmit = renderForm();
    expect(screen.getAllByRole("radio").map((chip) => chip.textContent)).toEqual(["At home", "Out"]);

    fireEvent.change(screen.getByLabelText("What's on the slip"), { target: { value: "Spa day" } });
    fireEvent.click(screen.getByRole("button", { name: "New tag" }));
    fireEvent.change(screen.getByRole("textbox", { name: "New tag" }), { target: { value: " Splurge " } });
    fireEvent.click(screen.getByRole("button", { name: "Add to Date Ideas" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ title: "Spa day", cuisine: "Splurge", link: null })));
    expect(await screen.findByRole("radio", { name: "Splurge" })).toBeInTheDocument();
  });

  it("needs neither a tag nor a link, and a second tap clears a tag", async () => {
    const onSubmit = renderForm();
    fireEvent.change(screen.getByLabelText("What's on the slip"), { target: { value: "Fondue night" } });
    fireEvent.click(screen.getByRole("radio", { name: "At home" }));
    fireEvent.click(screen.getByRole("radio", { name: "At home" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to Date Ideas" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ cuisine: null, link: null })));
  });

  it("will not add a slip whose link is not a web link", () => {
    const onSubmit = renderForm();
    fireEvent.change(screen.getByLabelText("What's on the slip"), { target: { value: "Sneaky" } });
    fireEvent.change(screen.getByLabelText("Link (optional)"), { target: { value: "javascript:alert(1)" } });
    expect(screen.getByText("That doesn't look like a web link.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to Date Ideas" })).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("needs something on the slip", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Add to Date Ideas" })).toBeDisabled();
  });
});
