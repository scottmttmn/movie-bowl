import { beforeEach, describe, expect, it, vi } from "vitest";

const getUserMock = vi.fn();
vi.mock("../_lib/supabaseAdmin.js", () => ({
  getSupabaseAdmin: () => ({ auth: { getUser: getUserMock } }),
}));
const callToolMock = vi.fn();
vi.mock("../_lib/mcpTools.js", () => ({
  MCP_TOOLS: [{ name: "list_bowls", inputSchema: { type: "object" } }],
  callMcpTool: (...args) => callToolMock(...args),
}));

import mcpHandler, { MCP_PROTOCOL_VERSIONS, negotiateProtocolVersion, resourceMetadata } from "../_lib/mcpServer.js";

function createRes() {
  return {
    statusCode: 200,
    headers: {},
    body: undefined,
    ended: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end() { this.ended = true; return this; },
  };
}

const request = (body, { token = "user-token", method = "POST" } = {}) => ({
  method,
  headers: { host: "staging.moviebowl.app", ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body,
});

describe("api/mcp", () => {
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "anon");
    getUserMock.mockReset().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null });
    callToolMock.mockReset();
  });

  it("answers only POST", async () => {
    const res = createRes();
    await mcpHandler(request(null, { method: "GET" }), res);
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toBe("POST");
  });

  it("asks for sign-in with a pointer to its resource metadata", async () => {
    const res = createRes();
    await mcpHandler(request({ jsonrpc: "2.0", id: 1, method: "initialize" }, { token: null }), res);
    expect(res.statusCode).toBe(401);
    expect(res.headers["www-authenticate"]).toBe(
      'Bearer resource_metadata="https://staging.moviebowl.app/.well-known/oauth-protected-resource/api/mcp"');
    expect(getUserMock).not.toHaveBeenCalled();
  });

  it("treats a token Supabase rejects as signed out", async () => {
    getUserMock.mockResolvedValue({ data: { user: null }, error: { message: "bad jwt" } });
    const res = createRes();
    await mcpHandler(request({ jsonrpc: "2.0", id: 1, method: "initialize" }), res);
    expect(res.statusCode).toBe(401);
    expect(res.headers["www-authenticate"]).toContain("resource_metadata=");
  });

  it("initializes with the client's protocol version when it knows it", async () => {
    const res = createRes();
    await mcpHandler(request({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }), res);
    expect(res.statusCode).toBe(200);
    expect(res.body.result.protocolVersion).toBe("2025-06-18");
    expect(res.body.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(res.body.result.serverInfo.name).toBe("movie-bowl");
    // The instructions name add_to_bowl's real argument; "bowl_id" once sent
    // Claude asking which bowl instead of using the home bowl.
    expect(res.body.result.instructions).toContain("leave bowl out");
    expect(res.body.result.instructions).not.toContain("bowl_id");
  });

  it("offers its newest protocol version to a client asking for an unknown one", () => {
    expect(negotiateProtocolVersion("1999-01-01")).toBe(MCP_PROTOCOL_VERSIONS[0]);
  });

  it("accepts notifications without an answer", async () => {
    const res = createRes();
    await mcpHandler(request({ jsonrpc: "2.0", method: "notifications/initialized" }), res);
    expect(res.statusCode).toBe(202);
    expect(res.ended).toBe(true);
  });

  it("refuses batches", async () => {
    const res = createRes();
    await mcpHandler(request([{ jsonrpc: "2.0", id: 1, method: "ping" }]), res);
    expect(res.statusCode).toBe(400);
  });

  it("lists its tools", async () => {
    const res = createRes();
    await mcpHandler(request({ jsonrpc: "2.0", id: 2, method: "tools/list" }), res);
    expect(res.body).toEqual({ jsonrpc: "2.0", id: 2, result: { tools: [{ name: "list_bowls", inputSchema: { type: "object" } }] } });
  });

  it("calls a tool as the signed-in person", async () => {
    callToolMock.mockResolvedValue({ content: [{ type: "text", text: "ok" }] });
    const createClientForToken = vi.fn(() => "user-client");
    const res = createRes();
    await mcpHandler(request({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_bowls", arguments: {} } }),
      res, { createClientForToken });
    expect(createClientForToken).toHaveBeenCalledWith("user-token");
    expect(callToolMock).toHaveBeenCalledWith("list_bowls", {}, { client: "user-client", userId: "user-1", accessToken: "user-token" });
    expect(res.body.result.content[0].text).toBe("ok");
  });

  it("names unknown tools and methods as JSON-RPC errors", async () => {
    const tool = createRes();
    await mcpHandler(request({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "drop_tables" } }), tool,
      { createClientForToken: () => ({}) });
    expect(tool.body.error.code).toBe(-32602);
    expect(callToolMock).not.toHaveBeenCalled();

    const method = createRes();
    await mcpHandler(request({ jsonrpc: "2.0", id: 5, method: "resources/list" }), method, { createClientForToken: () => ({}) });
    expect(method.body.error.code).toBe(-32601);
  });
});

describe("protected resource metadata", () => {
  beforeEach(() => vi.stubEnv("SUPABASE_URL", "https://project.supabase.co/"));

  it("points clients at this deployment's Supabase Auth", () => {
    const res = createRes();
    resourceMetadata({ method: "GET", headers: { host: "moviebowl.app" } }, res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      resource: "https://moviebowl.app/api/mcp",
      authorization_servers: ["https://project.supabase.co/auth/v1"],
    });
  });

  it("answers only GET", () => {
    const res = createRes();
    resourceMetadata({ method: "POST", headers: {} }, res);
    expect(res.statusCode).toBe(405);
  });
});
