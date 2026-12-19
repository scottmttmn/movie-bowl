import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TvRequestSheet from "../TvRequestSheet";

afterEach(() => {
  cleanup();
});

const signedInAs = (email) => () => Promise.resolve({ data: { session: { user: { email } } } });

describe("TvRequestSheet", () => {
  it("starts on Google TV with the sign-in filled in, and sends that address", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    render(<TvRequestSheet onClose={vi.fn()} send={send} getSession={signedInAs("me@example.com")} />);

    expect(screen.getByRole("radio", { name: /Google TV/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Other TVs/ })).toHaveAttribute("aria-checked", "false");
    await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("me@example.com"));

    fireEvent.click(screen.getByRole("button", { name: "Request the app" }));
    expect(await screen.findByText("Requested")).toBeInTheDocument();
    expect(screen.getByText("The install link comes to me@example.com")).toBeInTheDocument();
    expect(send).toHaveBeenCalledWith({ googleEmail: "me@example.com" });
  });

  it("does not overwrite an address someone has started typing", async () => {
    let resolve;
    const getSession = () => new Promise((done) => { resolve = done; });
    render(<TvRequestSheet onClose={vi.fn()} send={vi.fn()} getSession={getSession} />);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "tv@gmail.example" } });
    await waitFor(() => expect(resolve).toBeTypeOf("function"));
    resolve({ data: { session: { user: { email: "me@example.com" } } } });
    await new Promise((done) => setTimeout(done, 0));
    expect(screen.getByRole("textbox")).toHaveValue("tv@gmail.example");
  });

  it("asks for nothing it cannot send, and keeps the address when sending fails", async () => {
    const send = vi.fn().mockResolvedValue({ ok: false, message: "That's a lot at once. Try again in a while." });
    render(<TvRequestSheet onClose={vi.fn()} send={send} getSession={signedInAs(null)} />);

    const button = screen.getByRole("button", { name: "Request the app" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "not an address" } });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "tv@gmail.example" } });
    fireEvent.click(button);

    expect(await screen.findByRole("alert")).toHaveTextContent("That's a lot at once. Try again in a while.");
    expect(send).toHaveBeenCalledWith({ googleEmail: "tv@gmail.example" });
    expect(screen.getByRole("textbox")).toHaveValue("tv@gmail.example");
    expect(screen.getByRole("button", { name: "Request the app" })).toBeEnabled();
  });

  // Fire TV and the rest have no Play Store: they get the browser way in,
  // with nothing to request and no sample code to mistake for a real one.
  it("sends other TVs to /tv in their browser instead of asking for an account", () => {
    render(<TvRequestSheet onClose={vi.fn()} send={vi.fn()} getSession={signedInAs("me@example.com")} />);

    fireEvent.click(screen.getByRole("radio", { name: /Other TVs/ }));

    expect(screen.getByRole("radio", { name: /Other TVs/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request the app" })).not.toBeInTheDocument();
    expect(screen.getByText(`${window.location.host}/tv`)).toBeInTheDocument();
    expect(screen.getByText("Scan the code it shows with your phone")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: /Google TV/ }));
    expect(screen.getByRole("button", { name: "Request the app" })).toBeInTheDocument();
  });

  it("closes from its button", () => {
    const onClose = vi.fn();
    render(<TvRequestSheet onClose={onClose} send={vi.fn()} getSession={signedInAs(null)} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});
