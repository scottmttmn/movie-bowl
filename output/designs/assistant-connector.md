# Assistant connector (Claude first)

Status: **live for Claude in production since December 23, 2026; Meta Muse
allowed the same day, not yet tried against the real Muse.** It lists
bowls, searches TMDB, adds to a bowl, reads your own slips in one and draws from it,
and the draw plays on any screen open on the bowl, the television included.

## Why a connector, not Android

The September probe (`gemini-voice-capture.md`) tried to have the phone hand a
spoken request to the app, and Android only lets Gemini do that. An assistant
that takes custom connectors calls Movie Bowl directly instead, so it works
from any phone, and one server serves every such assistant. As of December
2026:

- **Claude** (and Claude Duet, which uses the same account's connectors)
  takes a custom connector by URL, signing in with OAuth. This is the first
  one.
- **Meta Muse** takes custom MCP connectors without review. Meta's help page
  does not describe an OAuth sign-in for them, but other MCP servers have
  recorded one: Muse registers itself (dynamic client registration), uses
  PKCE without a secret, and returns to
  `https://agent.meta.ai/api/hatch/oauth/callback`. One also lists the same
  path on `muse.ai`. So it uses this connector unchanged.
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
can only be turned away. Claude has one callback; Muse has two, one on each of
Meta's hosts.

## Tools

| Tool | Does |
| --- | --- |
| `list_bowls` | The person's bowls, which is home, how many slips each holds |
| `search_movies` | TMDB title search with ids and years |
| `add_to_bowl` | A TMDB movie into a movie bowl, a slip into an anything bowl, or a custom title; the home bowl when none is named |
| `draw_from_bowl` | A real draw: the bowl's method, the account's saved filters, everyone present |
| `list_bowl` | The person's own slips still in a bowl and any starter pack titles, with only a count for everyone else |

`list_bowl` says what My Movies shows. What someone else put in is not told
until it is drawn; their counts are the ones the people sheet already shows.

`add_to_bowl` follows the app's add: a title already in the bowl is reported
with who added it, a starter-pack copy is claimed, the 500-slip limit holds,
and the new title's filter metadata is warmed. It does not warm Watchmode
links, which the draw warms anyway.

## The draw

`api/_lib/mcpDraw.js` is `useBowl.handleDraw` without a phone. It reads the
bowl's slips, the account's `default_draw_settings` and services, the bowl's
filter-metadata cache (TMDB for any title the cache lacks) and the person's
"I have it" marks, builds the bowl page's filter object, and hands it to the
same `getDrawSelection` / `getResolvedDrawPool`. Person-first and title-first
pick on the server and persist through `draw_bowl_movie`; rotation sends the
resolved ids to `draw_bowl_movie_by_rotation`. The utils it imports carry
`.js` extensions so plain Node can load them (`nodeImports.test.js`).

What a phone keeps to itself does not reach it: nobody is marked away, no
finish-by time narrows Length, a device's own overrides of the saved
filters are unknown, and friends' one-night copies stay out. The watched date
comes from the `time_zone` the assistant passes, else UTC. A wrong draw is
undone the usual way, by returning it in the app within two hours.

### On the television

Once the draw is saved, the server announces it exactly as a drawing phone
does (`phone-to-tv-draw.md`): `buildLiveDraw` with the pool's preview, the
reveal from `getDrawReveal` (rotation's line-up from the RPC's own result),
and the person's name, sent on `bowl-live:<bowl>` through Realtime's REST
broadcast (`httpSend`) with the person's own token. The channel's policy,
`can_use_bowl_live_channel`, lets it through only for someone who may draw.
A television idle on the bowl's draw screen, and any web tab open on the
bowl, then plays the reveal after reloading and finding that draw, the same
checks as a phone's announcement. Nothing has to be listening: a failed or
unheard announcement is logged and the answer is unchanged.

## Setup (per Supabase project; staging first)

1. Supabase dashboard, Authentication > OAuth Server: enable it, set the
   authorization path to `/oauth/consent`, and allow dynamic client
   registration.
2. Authentication > URL Configuration: the Site URL must be the deployment's
   own origin (`https://staging.moviebowl.app` on staging), since the consent
   URL is the Site URL plus that path.
3. In Claude: Settings > Connectors > Add custom connector, URL
   `https://staging.moviebowl.app/api/mcp`.
4. In Muse: Settings > Connectors > Add custom connector with the same URL, or
   ask in chat: "Create a custom connector to the remote MCP server at
   https://staging.moviebowl.app/api/mcp, streamable HTTP, OAuth sign-in with
   dynamic client registration." If a pasted link says "Missing required
   parameters", sign in to muse.ai in that browser first, then open it again.

The functions read `SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or
`SUPABASE_ANON_KEY`), which every deployment already has.

## Showing people how

Quiet on purpose, since few people use these assistants yet: nothing on the
bowl page or the About page. Settings > Account has a **Connect an assistant**
row (`ConnectAssistantSheet`) with a sample exchange, this deploy's address to
copy, and Claude's steps in Claude's own button names, linking to its
connectors page. The ? panel's `connect_assistant` topic points at the row.

## Not yet

- Meta Muse in that sheet, once it has been tried against production. Its
  setup asks for a client ID, so it would be one message to copy into Muse.
- A place in Settings to see and disconnect connected assistants
  (`auth.oauth.listGrants` / `revokeGrant`). Until then, disconnect in Claude.
