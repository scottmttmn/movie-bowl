# Assistant connector (Claude first)

Status: **slice 1 built December 18, 2026, staging only.** It lists bowls,
searches TMDB, adds to a bowl and reads what is in one. Drawing is slice 2,
and playing that draw on the television is slice 3. Production waits for the
setup steps below to be done there too.

## Why a connector, not Android

The September probe (`gemini-voice-capture.md`) tried to have the phone hand a
spoken request to the app, and Android only lets Gemini do that. An assistant
that takes custom connectors calls Movie Bowl directly instead, so it works
from any phone, and one server serves every such assistant. As of December
2026:

- **Claude** (and Claude Duet, which uses the same account's connectors)
  takes a custom connector by URL, signing in with OAuth. This is the first
  one.
- **Meta Muse** takes custom MCP connectors without review, but documents
  only a pasted key for them, not an OAuth sign-in. A later slice.
- **OpenAI Dots** takes only the apps OpenAI lists. Not reachable yet.

## How it works

- `POST /api/mcp` is a stateless MCP server (streamable HTTP, one JSON body
  per request, no stream), rewritten into `api/movie-cache.js` so it takes no
  Vercel function slot. `api/_lib/mcpServer.js` speaks the protocol;
  `api/_lib/mcpTools.js` holds the tools.
- Without a valid token it answers `401` with
  `WWW-Authenticate: Bearer resource_metadata=...`, which points the
  assistant at `/.well-known/oauth-protected-resource/api/mcp`. That document
  names the deployment's own Supabase Auth as the authorization server.
- Supabase Auth's OAuth 2.1 server registers the assistant (dynamic client
  registration), and sends the person to `/oauth/consent`
  (`AssistantConsentPage`) to approve it while signed in to Movie Bowl.
- The access token is an ordinary Supabase user token. The tools create a
  Supabase client with it and the anon key, so every read and write goes
  through row-level security and the app's own RPCs, as that person. The
  service role is used only to check the token.

## Who may connect

Supabase lets any client register itself and call itself anything, so the
consent page decides by the address the approval goes back to, not by the
name: `ASSISTANT_CALLBACKS` in `src/lib/assistantConsent.js` lists the exact
callback of each assistant allowed. Anything else sees "Not connected" and
can only be turned away. Adding Muse later means adding its callback.

## Tools

| Tool | Does |
| --- | --- |
| `list_bowls` | The person's bowls, which is home, how many slips each holds |
| `search_movies` | TMDB title search with ids and years |
| `add_to_bowl` | A TMDB movie into a movie bowl, a slip into an anything bowl, or a custom title; the home bowl when none is named |
| `list_bowl` | What is still in a bowl and who added each |

`add_to_bowl` follows the app's add: a title already in the bowl is reported
with who added it, a starter-pack copy is claimed, the 500-slip limit holds,
and the new title's filter metadata is warmed. It does not warm Watchmode
links, which the draw warms anyway.

## Setup (per Supabase project; staging first)

1. Supabase dashboard, Authentication > OAuth Server: enable it, set the
   authorization path to `/oauth/consent`, and allow dynamic client
   registration.
2. Authentication > URL Configuration: the Site URL must be the deployment's
   own origin (`https://staging.moviebowl.app` on staging), since the consent
   URL is the Site URL plus that path.
3. In Claude: Settings > Connectors > Add custom connector, URL
   `https://staging.moviebowl.app/api/mcp`.

The functions read `SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or
`SUPABASE_ANON_KEY`), which every deployment already has.

## Not yet

- A help topic in `src/utils/helpTopics.js`, once it reaches production.
- A place in Settings to see and disconnect connected assistants
  (`auth.oauth.listGrants` / `revokeGrant`). Until then, disconnect in Claude.
