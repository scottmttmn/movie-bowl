import { describe, expect, it } from "vitest";
import { getMuseConnection } from "../museConnection";

const address = "https://moviebowl.app/api/mcp";

describe("getMuseConnection", () => {
  it("spells out every address, since Muse guesses the ones left out", () => {
    const { clientId, message } = getMuseConnection({ address, supabaseUrl: "https://uubibgnfqjvrjrhgkiuf.supabase.co/" });
    expect(message).toContain(`MCP server: ${address} (streamable HTTP)`);
    expect(message).toContain("Authorization URL: https://uubibgnfqjvrjrhgkiuf.supabase.co/auth/v1/oauth/authorize");
    expect(message).toContain("Token URL: https://uubibgnfqjvrjrhgkiuf.supabase.co/auth/v1/oauth/token");
    expect(message).toContain(`Client ID: ${clientId}`);
  });

  it("gives staging its own client, and an unknown project none", () => {
    const production = getMuseConnection({ address, supabaseUrl: "https://uubibgnfqjvrjrhgkiuf.supabase.co" });
    const staging = getMuseConnection({ address, supabaseUrl: "https://cocozzauiwcrlobbplho.supabase.co" });
    expect(staging.clientId).not.toBe(production.clientId);
    expect(getMuseConnection({ address, supabaseUrl: "http://127.0.0.1:54321" })).toBeNull();
    expect(getMuseConnection({ address, supabaseUrl: undefined })).toBeNull();
  });
});
