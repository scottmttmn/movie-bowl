import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  oauth: {
    getAuthorizationDetails: vi.fn(),
    approveAuthorization: vi.fn(),
    denyAuthorization: vi.fn(),
  },
}));

vi.mock("../../hooks/useAuth", () => ({
  default: () => ({ session: { user: { id: "me", email: "scott@example.com" } }, loading: false }),
}));
vi.mock("../../lib/supabase", () => ({ supabase: { auth: { oauth: mocks.oauth } } }));

import AssistantConsentPage from "../AssistantConsentPage";
import { getAssistantName } from "../../lib/assistantConsent";

const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const MUSE_CALLBACK = "https://agent.meta.ai/api/hatch/oauth/callback";

function renderPage(navigateTo, path = "/oauth/consent?authorization_id=auth-1") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/oauth/consent" element={<AssistantConsentPage navigateTo={navigateTo} />} />
      </Routes>
    </MemoryRouter>
  );
}

const details = (redirectUri) => ({
  data: { authorization_id: "auth-1", redirect_uri: redirectUri, client: { name: "Claude" }, scope: "" },
  error: null,
});

describe("AssistantConsentPage", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const mock of Object.values(mocks.oauth)) mock.mockReset();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("knows Claude only by its callback address", () => {
    expect(getAssistantName(CLAUDE_CALLBACK)).toBe("Claude");
    expect(getAssistantName("https://claude.ai.evil.example/api/mcp/auth_callback")).toBeNull();
    expect(getAssistantName("https://claude.ai/api/mcp/auth_callback?x=1")).toBeNull();
  });

  it("knows Muse only by Meta's two callback addresses", () => {
    expect(getAssistantName(MUSE_CALLBACK)).toBe("Meta Muse");
    expect(getAssistantName("https://muse.ai/api/hatch/oauth/callback")).toBe("Meta Muse");
    expect(getAssistantName("http://agent.meta.ai/api/hatch/oauth/callback")).toBeNull();
    expect(getAssistantName("https://agent.meta.ai.evil.example/api/hatch/oauth/callback")).toBeNull();
    expect(getAssistantName("https://agent.meta.ai/api/hatch/oauth/callback/x")).toBeNull();
  });

  it("asks before connecting Muse, then returns to it with the approval", async () => {
    mocks.oauth.getAuthorizationDetails.mockResolvedValue(details(MUSE_CALLBACK));
    mocks.oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: `${MUSE_CALLBACK}?code=c` }, error: null });
    const navigateTo = vi.fn();
    renderPage(navigateTo);

    expect(await screen.findByRole("heading", { name: "Connect Meta Muse?" })).toBeInTheDocument();
    expect(screen.getByText("Returns to agent.meta.ai")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith(`${MUSE_CALLBACK}?code=c`));
  });

  it("asks before connecting Claude, then returns to it with the approval", async () => {
    mocks.oauth.getAuthorizationDetails.mockResolvedValue(details(CLAUDE_CALLBACK));
    mocks.oauth.approveAuthorization.mockResolvedValue({ data: { redirect_url: `${CLAUDE_CALLBACK}?code=c` }, error: null });
    const navigateTo = vi.fn();
    renderPage(navigateTo);

    expect(await screen.findByRole("heading", { name: "Connect Claude?" })).toBeInTheDocument();
    expect(screen.getByText("scott@example.com")).toBeInTheDocument();
    expect(screen.getByText("Returns to claude.ai")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith(`${CLAUDE_CALLBACK}?code=c`));
    expect(mocks.oauth.approveAuthorization).toHaveBeenCalledWith("auth-1", { skipBrowserRedirect: true });
  });

  it("sends a cancel back to the assistant as a denial", async () => {
    mocks.oauth.getAuthorizationDetails.mockResolvedValue(details(CLAUDE_CALLBACK));
    mocks.oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: `${CLAUDE_CALLBACK}?error=access_denied` }, error: null });
    const navigateTo = vi.fn();
    renderPage(navigateTo);

    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith(`${CLAUDE_CALLBACK}?error=access_denied`));
    expect(mocks.oauth.approveAuthorization).not.toHaveBeenCalled();
  });

  it("never offers to connect an app it does not know, whatever it calls itself", async () => {
    mocks.oauth.getAuthorizationDetails.mockResolvedValue(details("https://claude-helper.example/callback"));
    mocks.oauth.denyAuthorization.mockResolvedValue({ data: { redirect_url: "https://claude-helper.example/callback?error=access_denied" }, error: null });
    const navigateTo = vi.fn();
    renderPage(navigateTo);

    expect(await screen.findByRole("heading", { name: "Not connected" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go back" }));
    await waitFor(() => expect(mocks.oauth.denyAuthorization).toHaveBeenCalledWith("auth-1", { skipBrowserRedirect: true }));
  });

  it("goes straight back when this account already connected the assistant", async () => {
    mocks.oauth.getAuthorizationDetails.mockResolvedValue({ data: { redirect_url: `${CLAUDE_CALLBACK}?code=c` }, error: null });
    const navigateTo = vi.fn();
    renderPage(navigateTo);
    await waitFor(() => expect(navigateTo).toHaveBeenCalledWith(`${CLAUDE_CALLBACK}?code=c`));
  });

  it("explains an expired or missing request", async () => {
    mocks.oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: { message: "not found" } });
    renderPage(vi.fn());
    expect(await screen.findByText(/This link has expired/)).toBeInTheDocument();

    cleanup();
    renderPage(vi.fn(), "/oauth/consent");
    expect(screen.getByText(/This link has expired/)).toBeInTheDocument();
    expect(mocks.oauth.getAuthorizationDetails).toHaveBeenCalledTimes(1);
  });

  it("lets the person try again when the answer fails", async () => {
    mocks.oauth.getAuthorizationDetails.mockResolvedValue(details(CLAUDE_CALLBACK));
    mocks.oauth.approveAuthorization.mockResolvedValue({ data: null, error: { message: "boom" } });
    renderPage(vi.fn());
    fireEvent.click(await screen.findByRole("button", { name: "Connect" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("didn't go through");
    expect(screen.getByRole("button", { name: "Connect" })).toBeEnabled();
  });
});
