import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signIn: vi.fn(),
  verifyEmailCode: vi.fn(),
  navigate: vi.fn(),
  locationState: null,
}));

vi.mock("../../hooks/useAuth", () => ({
  default: () => ({
    signIn: mocks.signIn,
    verifyEmailCode: mocks.verifyEmailCode,
  }),
}));

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useLocation: () => ({
      state: mocks.locationState,
    }),
    useNavigate: () => mocks.navigate,
  };
});

import LoginPage from "../LoginPage";

function renderLoginPage() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>
  );
}

describe("LoginPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.signIn.mockReset();
    mocks.signIn.mockResolvedValue({ error: null });
    mocks.locationState = null;
    mocks.verifyEmailCode.mockReset();
    mocks.verifyEmailCode.mockResolvedValue({ error: null });
    mocks.navigate.mockReset();
  });

  afterEach(() => {
    cleanup();
    delete window.navigator.standalone;
  });

  async function sendTo(email) {
    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: email } });
    fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link|email me a code/i }));
    return await screen.findByPlaceholderText("Code");
  }

  it("signs in with the emailed code and returns to the preserved route", async () => {
    mocks.locationState = {
      from: { pathname: "/accept-invite/token-123", search: "?x=1", hash: "" },
    };
    renderLoginPage();

    const codeInput = await sendTo("user@example.com");
    const submit = screen.getByRole("button", { name: "Sign in" });
    fireEvent.change(codeInput, { target: { value: "12 34a5" } });
    expect(codeInput).toHaveValue("12345");
    expect(submit).toBeDisabled();

    fireEvent.change(codeInput, { target: { value: "123456" } });
    fireEvent.click(submit);

    await waitFor(() => {
      expect(mocks.verifyEmailCode).toHaveBeenCalledWith("user@example.com", "123456");
      expect(mocks.navigate).toHaveBeenCalledWith("/accept-invite/token-123?x=1", { replace: true });
    });
  });

  it("goes home after a code sign-in with no preserved route", async () => {
    renderLoginPage();
    const codeInput = await sendTo("user@example.com");
    fireEvent.change(codeInput, { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(mocks.navigate).toHaveBeenCalledWith("/", { replace: true });
    });
  });

  it("keeps the code screen and says so when the code is wrong", async () => {
    mocks.verifyEmailCode.mockResolvedValue({ error: { message: "Token has expired or is invalid" } });
    renderLoginPage();
    const codeInput = await sendTo("user@example.com");
    fireEvent.change(codeInput, { target: { value: "654321" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("That code didn't work.")).toBeInTheDocument();
    expect(mocks.navigate).not.toHaveBeenCalled();
  });

  it("goes back to the email field for a different address", async () => {
    renderLoginPage();
    await sendTo("user@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Use a different email" }));

    expect(screen.getByPlaceholderText("Email")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Code")).not.toBeInTheDocument();
  });

  it("asks only for the code inside a home-screen app, where the link opens a browser", async () => {
    Object.defineProperty(window.navigator, "standalone", { value: true, configurable: true });
    renderLoginPage();

    expect(screen.getByRole("button", { name: "Email me a code" })).toBeInTheDocument();
    await sendTo("user@example.com");
    expect(screen.getByRole("status")).toHaveTextContent("Enter the code from your email.");
    expect(screen.queryByText(/tap the link/i)).not.toBeInTheDocument();
  });

  it("sends a magic link and shows success state", async () => {
    renderLoginPage();

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i }));

    await waitFor(() => {
      expect(mocks.signIn).toHaveBeenCalledWith("user@example.com", window.location.origin);
      expect(screen.getByText(/check your email\. tap the link, or enter the code/i)).toBeInTheDocument();
    });
  });

  it("uses the preserved route as the magic-link redirect target when present", async () => {
    mocks.locationState = {
      from: {
        pathname: "/accept-invite/token-123",
        search: "",
        hash: "",
      },
    };

    renderLoginPage();

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i }));

    await waitFor(() => {
      expect(mocks.signIn).toHaveBeenCalledWith(
        "user@example.com",
        `${window.location.origin}/accept-invite/token-123`
      );
    });
  });

  it("confirms a completed account deletion", () => {
    mocks.locationState = { accountDeleted: true };

    renderLoginPage();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Your account was permanently deleted."
    );
  });

  it("shows returned auth errors", async () => {
    mocks.signIn.mockResolvedValue({ error: { message: "Too many requests" } });

    renderLoginPage();

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i }));

    await waitFor(() => {
      expect(screen.getByText("Too many requests")).toBeInTheDocument();
    });
  });

  it("shows fallback error on unexpected failure", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.signIn.mockRejectedValue(new Error("boom"));

    renderLoginPage();

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i }));

    await waitFor(() => {
      expect(screen.getByText("Could not send the sign-in email. Please try again.")).toBeInTheDocument();
    });
    expect(errorSpy).toHaveBeenCalled();
  });

  it("disables submit while the request is in flight", async () => {
    let resolveSignIn;
    mocks.signIn.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSignIn = resolve;
        })
    );

    renderLoginPage();

    fireEvent.change(screen.getByPlaceholderText("Email"), {
      target: { value: "user@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: /email me a sign-in link/i }));

    expect(screen.getByRole("button", { name: /sending/i })).toBeDisabled();

    resolveSignIn({ error: null });

    await waitFor(() => {
      expect(screen.getByText(/check your email\. tap the link, or enter the code/i)).toBeInTheDocument();
    });
  });

  it("links signed-out visitors to the public About page", () => {
    renderLoginPage();

    expect(screen.getByRole("link", { name: /how it works/i })).toHaveAttribute(
      "href",
      "/about"
    );
  });
});
