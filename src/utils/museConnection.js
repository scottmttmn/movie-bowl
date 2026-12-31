// What someone sends Meta Muse to connect it to Movie Bowl. Muse writes its
// own connector from a chat message, and guesses any address the message
// leaves out, wrongly, so this spells out every one. Its connector page then
// asks for the client ID, which each Supabase project issues for itself: a
// public client (PKCE, no secret), registered by hand with Muse's callbacks.
// See output/designs/assistant-connector.md.
const MUSE_CLIENT_IDS = Object.freeze({
  "https://uubibgnfqjvrjrhgkiuf.supabase.co": "80178c73-3808-464f-8d9b-bd651f21fdcc",
  "https://cocozzauiwcrlobbplho.supabase.co": "e524ff2b-6fab-40e3-8bf4-b788f62f9095",
});

// Null where no client is registered, such as a local Supabase.
export function getMuseConnection({ address, supabaseUrl, clientIds = MUSE_CLIENT_IDS }) {
  const base = String(supabaseUrl || "").replace(/\/+$/, "");
  const clientId = clientIds[base];
  if (!clientId) return null;
  return {
    clientId,
    message: [
      "Create a new custom connector named moviebowl-app. Use these values exactly:",
      `MCP server: ${address} (streamable HTTP)`,
      "Auth: OAuth authorization code with PKCE S256, public client, no secret",
      `Client ID: ${clientId}`,
      `Authorization URL: ${base}/auth/v1/oauth/authorize`,
      `Token URL: ${base}/auth/v1/oauth/token`,
      "Scopes: openid email",
      "Show me the authorization URL you saved, then the link to connect.",
    ].join("\n"),
  };
}
