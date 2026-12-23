import { supabase } from "./supabase";

// The only assistants that may connect, by the exact address Supabase will
// send the approval to. Supabase lets any client register itself, so the
// consent page is where a look-alike named "Claude" is turned away: an
// approval only ever goes back to an address listed here. Add an assistant
// by adding its callback. See output/designs/assistant-connector.md.
export const ASSISTANT_CALLBACKS = Object.freeze({
  "https://claude.ai/api/mcp/auth_callback": "Claude",
  // Muse answers on either of Meta's two hosts.
  "https://agent.meta.ai/api/hatch/oauth/callback": "Meta Muse",
  "https://muse.ai/api/hatch/oauth/callback": "Meta Muse",
});

export function getAssistantName(redirectUri) {
  return ASSISTANT_CALLBACKS[String(redirectUri || "")] || null;
}

export function getRedirectHost(redirectUri) {
  try {
    return new URL(redirectUri).host;
  } catch {
    return "";
  }
}

// Resolves to { redirectUrl } when this account already approved the client,
// or { request } for the page to ask about.
export async function loadAssistantRequest(authorizationId, { client = supabase } = {}) {
  const { data, error } = await client.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error) throw error;
  if (!data?.authorization_id) return { redirectUrl: data?.redirect_url || null };
  return {
    request: {
      authorizationId: data.authorization_id,
      clientName: data.client?.name || "",
      redirectUri: data.redirect_uri || "",
      assistant: getAssistantName(data.redirect_uri),
    },
  };
}

export async function answerAssistantRequest(authorizationId, approve, { client = supabase } = {}) {
  const decide = approve ? client.auth.oauth.approveAuthorization : client.auth.oauth.denyAuthorization;
  const { data, error } = await decide.call(client.auth.oauth, authorizationId, { skipBrowserRedirect: true });
  if (error) throw error;
  return data?.redirect_url || null;
}
