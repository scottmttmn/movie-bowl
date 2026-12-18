import { createClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "./supabaseAdmin.js";
import { MCP_TOOLS, callMcpTool } from "./mcpTools.js";

// Movie Bowl as a remote MCP server, so an assistant that takes custom
// connectors (Claude, and Claude Duet through it) can add to a bowl by voice
// or text. Streamable HTTP without the stream: every request is one JSON-RPC
// message answered with one JSON body, which is all a stateless Vercel
// function can hold and all these tools need. See
// output/designs/assistant-connector.md.

export const MCP_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SERVER_INFO = { name: "movie-bowl", title: "Movie Bowl", version: "1.0.0" };
const INSTRUCTIONS = "Movie Bowl keeps shared bowls of movies (or of anything) that a group draws from. "
  + "To add a movie, find it with search_movies and pass its tmdb_id to add_to_bowl. "
  + "To pick what to watch, call draw_from_bowl: it is a real draw, the same as the Draw button, so call it only when the person asks to draw. "
  + "When the person doesn't name a bowl, leave bowl out: that uses their home bowl, so don't ask which bowl first. "
  + "Say which bowl you used when you answer.";

function getSupabaseUrl() {
  return process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
}

function getAnonKey() {
  return process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
}

function getOrigin(req) {
  const host = String(req.headers?.["x-forwarded-host"] || req.headers?.host || "").split(",")[0].trim();
  return host ? `https://${host}` : "https://moviebowl.app";
}

export function getResourceMetadataUrl(req) {
  return `${getOrigin(req)}/.well-known/oauth-protected-resource/api/mcp`;
}

// RFC 9728: tells a client which authorization server issues tokens for the
// connector. That is this deployment's own Supabase Auth, whose OAuth 2.1
// server sends people to /oauth/consent to approve the client.
export function resourceMetadata(req, res) {
  if (req.method !== "GET") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  const supabaseUrl = getSupabaseUrl();
  if (!supabaseUrl) {
    res.status(503).json({ error: "Not configured" });
    return;
  }
  res.setHeader?.("Cache-Control", "public, max-age=300");
  res.status(200).json({
    resource: `${getOrigin(req)}/api/mcp`,
    authorization_servers: [`${supabaseUrl.replace(/\/+$/, "")}/auth/v1`],
    bearer_methods_supported: ["header"],
    resource_name: "Movie Bowl",
  });
}

function getBearerToken(req) {
  return String(req.headers?.authorization || "").match(/^Bearer\s+(\S+)$/i)?.[1] || null;
}

function unauthorized(req, res) {
  res.setHeader?.("WWW-Authenticate", `Bearer resource_metadata="${getResourceMetadataUrl(req)}"`);
  res.status(401).json({ error: "Unauthorized" });
}

const rpcResult = (id, result) => ({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

// The tools act as the person through row-level security and the same RPCs
// the app calls, never through the service role, so a connector can do no
// more than that person could in the app.
function createUserClient(token) {
  return createClient(getSupabaseUrl(), getAnonKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

export function negotiateProtocolVersion(requested) {
  return MCP_PROTOCOL_VERSIONS.includes(requested) ? requested : MCP_PROTOCOL_VERSIONS[0];
}

export async function handleMcpMessage(message, context) {
  const { id, method, params } = message || {};
  if (message?.jsonrpc !== "2.0" || typeof method !== "string") {
    return rpcError(id, -32600, "Invalid request");
  }
  switch (method) {
    case "initialize":
      return rpcResult(id, {
        protocolVersion: negotiateProtocolVersion(params?.protocolVersion),
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: MCP_TOOLS });
    case "tools/call": {
      const name = params?.name;
      if (!MCP_TOOLS.some((tool) => tool.name === name)) {
        return rpcError(id, -32602, `Unknown tool: ${name}`);
      }
      return rpcResult(id, await callMcpTool(name, params?.arguments || {}, context));
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

export default async function mcpHandler(req, res, { createClientForToken = createUserClient } = {}) {
  // No server-to-client stream and no sessions to end, so only POST.
  if (req.method !== "POST") {
    res.setHeader?.("Allow", "POST");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  const token = getBearerToken(req);
  if (!token) {
    unauthorized(req, res);
    return;
  }
  if (!getSupabaseUrl() || !getAnonKey()) {
    res.status(503).json({ error: "Not configured" });
    return;
  }

  let user;
  try {
    const { data, error } = await getSupabaseAdmin().auth.getUser(token);
    user = data?.user;
    if (error || !user) {
      unauthorized(req, res);
      return;
    }
  } catch (error) {
    console.error("[api/mcp] Failed to verify token", error?.message || error);
    res.status(500).json({ error: "Internal server error" });
    return;
  }

  const message = req.body;
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    res.status(400).json(rpcError(null, -32600, "Send one JSON-RPC message per request"));
    return;
  }
  // A notification or a response from the client needs no answer.
  if (message.id === undefined || message.id === null) {
    res.status(202).end();
    return;
  }

  try {
    const answer = await handleMcpMessage(message, {
      client: message.method === "tools/call" ? createClientForToken(token) : null,
      userId: user.id,
      accessToken: token,
    });
    res.status(200).json(answer);
  } catch (error) {
    console.error("[api/mcp] Request failed", error?.message || error);
    res.status(200).json(rpcError(message.id, -32603, "Something went wrong. Try again."));
  }
}
