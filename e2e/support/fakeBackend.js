import { expect, test as base } from "@playwright/test";

export const E2E_SUPABASE_ORIGIN = "http://127.0.0.1:54321";
// The Vite server playwright.config.js starts. Requests to it are the app
// serving itself and are the only ones that leave this fake untouched.
export const E2E_APP_ORIGIN = "http://127.0.0.1:4173";
// Posters are the one external asset the app fetches directly, rather than
// through /api/*, so they are the one external origin this fake has to answer
// for by name.
export const TMDB_IMAGE_ORIGIN = "https://image.tmdb.org";
export const WIKIDATA_ORIGIN = "https://www.wikidata.org";
const AUTH_STORAGE_KEY = "sb-127-auth-token";

// Nothing asserts a poster's pixels, only that one arrived, so a neutral slug
// of the right shape is the whole requirement. Seeded artwork is a different
// job and belongs to captureSetup, which serves its own fixtures.
const PLACEHOLDER_POSTER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 3"><rect width="2" height="3" fill="#1e293b"/></svg>`;

/**
 * Where one request belongs. Split out from the route handler so the boundary
 * policy can be read and tested without a browser.
 */
export function classifyRequest(url) {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "internal";
  if (url.origin === E2E_SUPABASE_ORIGIN) return "supabase";
  if (url.pathname.startsWith("/api/")) return "appApi";
  if (url.origin === TMDB_IMAGE_ORIGIN) return "posterImage";
  if (url.origin === WIKIDATA_ORIGIN && url.pathname === "/w/api.php") return "wikidata";
  if (url.origin === E2E_APP_ORIGIN) return "internal";
  return "external";
}

export const DEFAULT_USER = {
  id: "user-smoke",
  email: "smoke@example.com",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  identities: [],
};

// The shared member identity is the profile display name, never the email
// address, so the seeded account carries one the directories can return.
export const DEFAULT_DISPLAY_NAME = "Smoke Tester";

function createInitialState() {
  return {
    currentUser: { ...DEFAULT_USER },
    profiles: [
      {
        id: DEFAULT_USER.id,
        email: DEFAULT_USER.email,
        display_name: DEFAULT_DISPLAY_NAME,
        streaming_services: [],
        default_draw_settings: null,
        remove_from_bowls_on_solo_draw: false,
      },
    ],
    bowls: [],
    bowl_members: [],
    bowl_movies: [],
    bowl_draw_events: [],
    // A rotation scenario supplies the transaction's exact selected row and
    // queue. The browser fake does not reimplement Postgres's ranking logic.
    rotationDraw: null,
    user_watch_events: [],
    // Rows as the database keys them: a TMDB movie by tmdb_id, a custom title
    // by the watch_event_id it was rated on.
    user_movie_ratings: [],
    // Movies a person has marked "I have it", by TMDB id.
    user_owned_movies: [],
    providerLinks: {},
    solo_draw_removed_copies: [],
    bowl_invites: [],
    bowl_add_links: [],
    bowl_draw_permissions: [],
    addLinks: {},
    tmdbSearchResults: [],
    tmdbProviders: {},
    // TMDB id -> Wikidata id, returned as the details' external_ids.
    tmdbWikidataIds: {},
    // Wikidata id -> English Wikipedia article URL.
    wikipediaArticles: {},
    titleDepartures: {},
    titleDepartureCache: {},
    titleDepartureFetches: [],
    feedbackReports: [],
    // Watch History share links by owner id: { token, include_comments }.
    watchShareLinks: {},
    // People search answers nobody unless a test seeds someone, so every
    // title search keeps looking as it did before people existed.
    tmdbPeople: [],
    tmdbPersonMovies: {},
    // Which of a person's movies are on the viewer's services, by person id.
    tmdbPersonOnServices: {},
    // What a search that found nothing is retried as; null suggests nothing.
    tmdbSuggestion: null,
    // What a described search answers: { status, terms, results }. Null reads
    // nothing from it, so no ordinary search grows a sparkle.
    describedSearch: null,
    // The help panel's answers: the topic id the model would choose for each
    // question, and every question asked. A question not listed has no topic.
    helpTopics: {},
    helpQuestions: [],
    // Starter pack photos by person; nobody has one unless a test seeds it.
    starterPackPeople: {},
    // Each pack's TMDB candidates by slug; a pack nobody seeded has none.
    starterPackCandidates: {},
  };
}

function encodeJwtPart(value) {
  return Buffer.from(JSON.stringify(value))
    .toString("base64url");
}

function createAccessToken(user, expiresAt) {
  return [
    encodeJwtPart({ alg: "HS256", typ: "JWT" }),
    encodeJwtPart({
      aud: "authenticated",
      exp: expiresAt,
      sub: user.id,
      email: user.email,
      role: "authenticated",
    }),
    "e2e-signature",
  ].join(".");
}

function createSession(user = DEFAULT_USER) {
  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60;
  return {
    access_token: createAccessToken(user, expiresAt),
    refresh_token: "movie-bowl-e2e-refresh-token",
    token_type: "bearer",
    expires_in: 60 * 60,
    expires_at: expiresAt,
    user: {
      ...DEFAULT_USER,
      ...user,
      email_confirmed_at: "2026-08-21T12:00:00.000Z",
      created_at: "2026-08-21T12:00:00.000Z",
      updated_at: "2026-08-21T12:00:00.000Z",
    },
  };
}

function corsHeaders() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "authorization, apikey, content-type, prefer, x-client-info",
    "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
  };
}

function formatCalendarDateAtTimeZone(value, timeZone = "UTC") {
  const dateParts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const partValues = Object.fromEntries(dateParts.map((part) => [part.type, part.value]));
  return `${partValues.year}-${partValues.month}-${partValues.day}`;
}

async function fulfillJson(route, body, status = 200, headers = {}) {
  await route.fulfill({
    status,
    contentType: "application/json",
    headers: { ...corsHeaders(), ...headers },
    body: body === undefined ? "" : JSON.stringify(body),
  });
}

function decodeFilterValue(value) {
  const stringValue = String(value ?? "");
  if (stringValue === "null") return null;
  if (stringValue === "true") return true;
  if (stringValue === "false") return false;
  return stringValue;
}

function valuesEqual(left, right) {
  if (right === null) return left == null;
  return String(left ?? "") === String(right);
}

function matchesFilter(row, key, expression) {
  if (["select", "order", "limit", "offset", "on_conflict"].includes(key)) {
    return true;
  }

  if (expression.startsWith("eq.")) {
    return valuesEqual(row[key], decodeFilterValue(expression.slice(3)));
  }
  if (expression.startsWith("is.")) {
    return valuesEqual(row[key], decodeFilterValue(expression.slice(3)));
  }
  if (expression.startsWith("gt.")) {
    return row[key] != null && Number(row[key]) > Number(expression.slice(3));
  }
  if (expression.startsWith("ilike.")) {
    const pattern = expression.slice(6).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*");
    return new RegExp(`^${pattern}$`, "i").test(String(row[key] ?? ""));
  }
  if (expression.startsWith("in.(") && expression.endsWith(")")) {
    const values = expression
      .slice(4, -1)
      .split(",")
      .map((value) => value.replace(/^"|"$/g, ""));
    return values.some((value) => valuesEqual(row[key], value));
  }

  return true;
}

function filterRows(rows, searchParams) {
  let filtered = [...rows];
  for (const [key, expression] of searchParams.entries()) {
    filtered = filtered.filter((row) => matchesFilter(row, key, expression));
  }

  const order = searchParams.get("order");
  if (order) {
    const orderRules = order.split(",").map((rule) => {
      const [field, direction = "asc"] = rule.split(".");
      return { field, direction };
    });
    filtered.sort((left, right) => {
      for (const { field, direction } of orderRules) {
        const leftValue = left[field] ?? "";
        const rightValue = right[field] ?? "";
        const comparison = String(leftValue).localeCompare(String(rightValue));
        if (comparison !== 0) return direction === "desc" ? -comparison : comparison;
      }
      return 0;
    });
  }

  const limitParam = searchParams.get("limit");
  if (limitParam === null) {
    return filtered;
  }

  const limit = Number(limitParam);
  return Number.isFinite(limit) && limit >= 0 ? filtered.slice(0, limit) : filtered;
}

function wantsObject(request) {
  return String(request.headers().accept || "").includes("application/vnd.pgrst.object+json");
}

function responseShape(request, rows) {
  return wantsObject(request) ? rows[0] ?? null : rows;
}

function nextId(state, prefix, table) {
  return `${prefix}-${state[table].length + 1}`;
}

function normalizeInsertedRows(body) {
  return Array.isArray(body) ? body : [body];
}

// Exported so surfaces other than the Playwright suite can borrow it -- the
// visual-history capture signs a browser in exactly this way.
export class FakeBackend {
  constructor() {
    this.state = createInitialState();
    this.requests = [];
    this.unhandledRequests = [];
    this.pageErrors = [];
    this.consoleErrors = [];
    // Realtime is a websocket rather than a request, so it has its own fake:
    // one hub per backend, shared by every page installed on it, which is what
    // lets a phone and a television in the same test hear each other.
    this.realtime = { sockets: new Set(), broadcasts: [], nextRef: 1 };
  }

  async install(page) {
    await page.routeWebSocket(
      (url) => url.origin.replace(/^ws/, "http") === E2E_SUPABASE_ORIGIN && url.pathname === "/realtime/v1/websocket",
      (ws) => this.handleRealtime(ws)
    );

    // WebKit cancels a page's in-flight requests the moment it navigates or
    // reloads, and reports each one: as "Load failed" to the code that made
    // it, which the app logs, and as an access-control error of its own.
    // Chromium lets them go quietly. Every request here is answered by this
    // fake or recorded as unhandled, so in WebKit those two messages can only
    // mean a page that was being left; anything else still fails the test.
    const webkit = page.context?.().browser?.()?.browserType().name() === "webkit";
    const leftBehind = (text) => webkit && /TypeError: Load failed|due to access control checks/.test(text);
    page.on("pageerror", (error) => {
      if (!leftBehind(error.message)) this.pageErrors.push(error.message);
    });
    page.on("console", (message) => {
      if (message.type() === "error" && !leftBehind(message.text())) this.consoleErrors.push(message.text());
    });

    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      switch (classifyRequest(url)) {
        case "supabase":
          await this.handleSupabase(route);
          return;
        case "appApi":
          await this.handleAppApi(route);
          return;
        case "posterImage":
          await route.fulfill({
            status: 200,
            contentType: "image/svg+xml",
            body: PLACEHOLDER_POSTER,
          });
          return;
        case "wikidata":
          await this.handleWikidata(route, url);
          return;
        case "internal":
          await route.continue();
          return;
        default:
          // Letting these through reached the real host: fine on a machine with
          // open egress, a console full of refused requests anywhere else, and
          // in both cases an external call this fake is here to stand in for.
          // The fixture already asserts none gets through -- until now that
          // assertion could not see one, because continue() never recorded it.
          await this.unhandled(route, `Unhandled external request ${url.origin}${url.pathname}`);
      }
    });
  }

  // Only the one lookup the app makes: an English sitelink for a Wikidata id.
  async handleWikidata(route, url) {
    const id = url.searchParams.get("ids");
    const article = this.state.wikipediaArticles[id];
    await fulfillJson(
      route,
      { entities: { [id]: { id, sitelinks: article ? { enwiki: { site: "enwiki", url: article } } : {} } } },
    );
  }

  async authenticate(page, user = this.state.currentUser) {
    this.state.currentUser = { ...DEFAULT_USER, ...user };
    const existingProfile = this.state.profiles.find((profile) => profile.id === user.id);
    if (!existingProfile) {
      this.state.profiles.push({
        id: user.id,
        email: user.email,
        display_name: user.display_name ?? null,
        streaming_services: [],
        default_draw_settings: null,
      });
    }
    await page.addInitScript(
      ({ storageKey, session }) => {
        window.localStorage.setItem(storageKey, JSON.stringify(session));
      },
      { storageKey: AUTH_STORAGE_KEY, session: createSession(this.state.currentUser) }
    );
  }

  async handleSupabase(route) {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const body = request.postDataJSON?.() ?? null;
    this.requests.push({ method, pathname: url.pathname, body });

    if (method === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders(), body: "" });
      return;
    }

    if (url.pathname === "/auth/v1/otp" && method === "POST") {
      await fulfillJson(route, {});
      return;
    }

    // The code from the sign-in email. "123456" is the one this fake accepts.
    if (url.pathname === "/auth/v1/verify" && method === "POST") {
      if (body?.token !== "123456") {
        await fulfillJson(route, { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }, 403);
        return;
      }
      await fulfillJson(route, createSession(this.state.currentUser));
      return;
    }

    if (url.pathname === "/auth/v1/logout" && method === "POST") {
      await fulfillJson(route, {});
      return;
    }

    if (url.pathname.startsWith("/rest/v1/rpc/") && method === "POST") {
      const rpcName = url.pathname.split("/").pop();
      await this.handleRpc(route, rpcName, body || {});
      return;
    }

    if (url.pathname.startsWith("/rest/v1/")) {
      const table = url.pathname.slice("/rest/v1/".length);
      if (!Array.isArray(this.state[table])) {
        await this.unhandled(route, `Unknown Supabase table ${table}`);
        return;
      }
      await this.handleTable(route, table, url, body);
      return;
    }

    await this.unhandled(route, `Unhandled Supabase request ${method} ${url.pathname}`);
  }

  async handleTable(route, table, url, body) {
    const request = route.request();
    const method = request.method();

    if (method === "GET") {
      // RLS: a person reads only their own ratings and marks.
      const visible = table === "user_movie_ratings" || table === "user_owned_movies"
        ? this.state[table].filter((row) => row.user_id === this.state.currentUser?.id)
        : this.state[table];
      const rows = filterRows(visible, url.searchParams);
      await fulfillJson(route, responseShape(request, rows), 200, {
        "content-range": rows.length > 0 ? `0-${rows.length - 1}/${rows.length}` : "*/0",
      });
      return;
    }

    if (method === "POST") {
      const sourceRows = normalizeInsertedRows(body || {});
      const existingMemberships =
        table === "bowl_members"
          ? sourceRows.map((sourceRow) =>
              this.state.bowl_members.find(
                (member) =>
                  member.bowl_id === sourceRow.bowl_id && member.user_id === sourceRow.user_id
              )
            )
          : [];
      if (existingMemberships.length > 0 && existingMemberships.every(Boolean)) {
        await fulfillJson(route, responseShape(request, existingMemberships));
        return;
      }

      const insertedRows = sourceRows.map((sourceRow) => {
        const now = new Date().toISOString();
        const row = { ...sourceRow };
        if (table === "profiles") {
          const existing = this.state.profiles.find((profile) => profile.id === row.id);
          if (existing) {
            Object.assign(existing, row);
            return existing;
          }
        }
        if (table === "bowls") {
          row.id ||= nextId(this.state, "bowl", table);
          row.created_at ||= now;
          row.updated_at ||= now;
          row.draw_access_mode ||= "all_members";
          row.draw_method ||= "person_first";
        }
        if (table === "bowl_members") {
          row.id ||= nextId(this.state, "member", table);
        }
        if (table === "bowl_movies") {
          row.id ||= nextId(this.state, "movie", table);
          row.tmdb_id ??= -(this.state.bowl_movies.length + 1);
          row.added_at ||= now;
          row.drawn_at ??= null;
          row.drawn_by ??= null;
        }
        if (table === "bowl_invites") {
          row.id ||= nextId(this.state, "invite", table);
          row.created_at ||= now;
          row.accepted_at ??= null;
        }
        this.state[table].push(row);
        if (table === "bowls") this.resolveDefault(row.owner_id);
        if (table === "bowl_members") this.resolveDefault(row.user_id);
        return row;
      });
      await fulfillJson(route, responseShape(request, insertedRows), 201, {
        "content-range": `0-${Math.max(0, insertedRows.length - 1)}/${insertedRows.length}`,
      });
      return;
    }

    if (method === "PATCH") {
      const matchingRows = filterRows(this.state[table], url.searchParams);
      matchingRows.forEach((row) => Object.assign(row, body || {}));
      await fulfillJson(route, responseShape(request, matchingRows));
      return;
    }

    if (method === "DELETE") {
      const matchingRows = new Set(filterRows(this.state[table], url.searchParams));
      this.state[table] = this.state[table].filter((row) => !matchingRows.has(row));
      await fulfillJson(route, responseShape(request, [...matchingRows]));
      return;
    }

    await this.unhandled(route, `Unhandled table request ${method} ${table}`);
  }

  accessibleBowlRows(userId = this.state.currentUser.id) {
    return this.state.bowls.filter((bowl) => bowl.owner_id === userId
      || this.state.bowl_members.some((member) => member.bowl_id === bowl.id && member.user_id === userId))
      .map((bowl) => ({ ...bowl,
        kind: bowl.kind || "movies",
        emoji: bowl.emoji ?? null,
        remaining_count: this.state.bowl_movies.filter((movie) => movie.bowl_id === bowl.id && movie.drawn_at == null).length,
        member_count: new Set([bowl.owner_id, ...this.state.bowl_members.filter((member) => member.bowl_id === bowl.id).map((member) => member.user_id)]).size,
        last_activity_at: bowl.updated_at || bowl.created_at || null,
      }));
  }

  resolveDefault(userId = this.state.currentUser.id) {
    this.state.defaults ||= {};
    const bowls = this.accessibleBowlRows(userId);
    if (!bowls.some((bowl) => bowl.id === this.state.defaults[userId])) {
      const ranked = [...bowls].sort((a, b) => b.remaining_count - a.remaining_count
        || a.name.trim().toLowerCase().localeCompare(b.name.trim().toLowerCase()) || a.id.localeCompare(b.id));
      this.state.defaults[userId] = ranked[0]?.id || null;
    }
    return { default_bowl_id: this.state.defaults[userId], bowls };
  }

  // Importing watch history: entries saved under one batch, skipping the same
  // movie on the same day, and undone by that batch, as the database does.
  async handleImportRpc(route, rpcName, args) {
    const userId = this.state.currentUser?.id;
    if (rpcName === "import_my_watch_events") {
      let imported = 0;
      let skipped = 0;
      for (const entry of args.p_entries || []) {
        const tmdbId = Number(entry.tmdb_id) > 0 ? Number(entry.tmdb_id) : null;
        const exists = this.state.user_watch_events.some((event) => event.user_id === userId
          && event.watched_on === entry.watched_on
          && (tmdbId ? Number(event.tmdb_id) === tmdbId : String(event.title).toLowerCase() === String(entry.title).toLowerCase()));
        if (exists) {
          skipped += 1;
          continue;
        }
        const id = nextId(this.state, "watch", "user_watch_events");
        this.state.user_watch_events.push({
          id, user_id: userId, source_kind: "manual", bowl_name: null, tmdb_id: tmdbId, title: entry.title,
          poster_path: entry.poster_path || null, release_date: entry.release_date || null, runtime: entry.runtime || null,
          genres: entry.genres || [], overview: entry.overview || null, note: null, personal_note: null,
          watched_on: entry.watched_on, import_batch_id: args.p_batch_id,
          created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        });
        if (entry.rating != null && tmdbId && !this.state.user_movie_ratings.some((row) => row.user_id === userId && row.tmdb_id === tmdbId)) {
          this.state.user_movie_ratings.push({ id: `rating-${id}`, user_id: userId, tmdb_id: tmdbId, watch_event_id: null, rating: entry.rating });
        }
        imported += 1;
      }
      await fulfillJson(route, { imported, skipped });
      return true;
    }
    if (rpcName === "undo_my_watch_import") {
      const before = this.state.user_watch_events.length;
      this.state.user_watch_events = this.state.user_watch_events.filter(
        (event) => !(event.user_id === userId && event.import_batch_id === args.p_batch_id)
      );
      await fulfillJson(route, before - this.state.user_watch_events.length);
      return true;
    }
    return false;
  }

  // The share-link functions, shaped as the database answers them: the owner's
  // own link or null, and a public read that leaves out bowls and slip reasons.
  async handleWatchShareRpc(route, rpcName, args) {
    const links = this.state.watchShareLinks;
    const toBody = (link) => (link ? { token: link.token, include_comments: link.include_comments } : null);
    const userId = this.state.currentUser?.id;

    if (rpcName === "get_my_watch_history_share_link") {
      await fulfillJson(route, toBody(links[userId]));
      return true;
    }
    if (rpcName === "save_my_watch_history_share_link") {
      links[userId] ||= { token: `share${Object.keys(links).length + 1}token0000000000000000000000` };
      links[userId].include_comments = Boolean(args.p_include_comments);
      await fulfillJson(route, toBody(links[userId]));
      return true;
    }
    if (rpcName === "delete_my_watch_history_share_link") {
      delete links[userId];
      await fulfillJson(route, null);
      return true;
    }
    if (rpcName === "get_shared_watch_history") {
      const ownerId = Object.keys(links).find((id) => links[id].token === args.p_token);
      if (!ownerId) {
        await fulfillJson(route, null);
        return true;
      }
      const link = links[ownerId];
      const entries = this.state.user_watch_events
        .filter((event) => event.user_id === ownerId)
        .sort((a, b) => String(b.watched_on).localeCompare(String(a.watched_on))
          || String(b.created_at).localeCompare(String(a.created_at)))
        .map((event) => ({
          tmdb_id: event.tmdb_id,
          title: event.title,
          poster_path: event.poster_path,
          release_date: event.release_date,
          watched_on: event.watched_on,
          personal_note: link.include_comments ? event.personal_note ?? null : null,
          rating: link.include_comments ? this.ratingFor(ownerId, event) : null,
        }));
      const profile = this.state.profiles.find((row) => row.id === ownerId);
      await fulfillJson(route, {
        display_name: profile?.display_name ?? null,
        include_comments: link.include_comments,
        entries,
      });
      return true;
    }
    return false;
  }

  // The rating a person gave the movie of one of their entries, keyed the way
  // the database keys it.
  ratingFor(userId, event) {
    const row = this.state.user_movie_ratings.find((rating) =>
      rating.user_id === userId && (Number(event?.tmdb_id) > 0
        ? Number(rating.tmdb_id) === Number(event.tmdb_id)
        : rating.watch_event_id === event?.id)
    );
    return row?.rating ?? null;
  }

  async handleRatingRpc(route, rpcName, args) {
    const userId = this.state.currentUser?.id;

    if (rpcName === "set_my_movie_owned" || rpcName === "set_my_movie_copy_place") {
      const tmdbId = Number(args.p_tmdb_id);
      const mark = this.state.user_owned_movies.find(
        (row) => row.user_id === userId && Number(row.tmdb_id) === tmdbId
      );
      const isPlacing = rpcName === "set_my_movie_copy_place";
      const isOwned = isPlacing ? Boolean(args.p_place || mark) : args.p_owned;
      const place = (isPlacing ? args.p_place : mark?.place) ?? null;
      const profile = this.state.profiles.find((row) => row.id === userId);
      this.state.user_owned_movies = this.state.user_owned_movies.filter(
        (row) => !(row.user_id === userId && Number(row.tmdb_id) === tmdbId)
      );
      if (isOwned) {
        this.state.user_owned_movies.push({ user_id: userId, tmdb_id: tmdbId, place });
        const services = profile?.streaming_services || [];
        if (profile && !services.includes("I have it")) profile.streaming_services = [...services, "I have it"];
      }
      await fulfillJson(route, profile?.streaming_services || []);
      return true;
    }

    if (rpcName === "set_my_movie_rating") {
      const event = this.state.user_watch_events.find(
        (row) => row.id === args.p_watch_event_id && row.user_id === userId
      );
      if (!event) {
        await fulfillJson(route, { code: "P0002", message: "That movie is not in your watch history" }, 404);
        return true;
      }
      const byTmdb = Number(event.tmdb_id) > 0;
      const matches = (row) => row.user_id === userId && (byTmdb
        ? Number(row.tmdb_id) === Number(event.tmdb_id)
        : row.watch_event_id === event.id);
      this.state.user_movie_ratings = this.state.user_movie_ratings.filter((row) => !matches(row));
      if (args.p_rating != null) {
        this.state.user_movie_ratings.push({
          user_id: userId,
          tmdb_id: byTmdb ? Number(event.tmdb_id) : null,
          watch_event_id: byTmdb ? null : event.id,
          rating: Number(args.p_rating),
        });
      }
      await fulfillJson(route, { rating: args.p_rating ?? null });
      return true;
    }

    if (rpcName === "get_bowl_watched_ratings") {
      const bowl = this.state.bowls.find((row) => row.id === args.p_bowl_id);
      const memberIds = new Set([
        bowl?.owner_id,
        ...this.state.bowl_members.filter((m) => m.bowl_id === args.p_bowl_id).map((m) => m.user_id),
      ].filter(Boolean));
      if (!memberIds.has(userId)) {
        await fulfillJson(route, []);
        return true;
      }
      const rows = [];
      this.state.bowl_draw_events
        .filter((draw) => draw.bowl_id === args.p_bowl_id && !draw.returned_at && !draw.removed_at)
        .forEach((draw) => {
          const rated = [...memberIds].flatMap((memberId) => {
            const entries = this.state.user_watch_events.filter((event) => event.user_id === memberId && (
              Number(draw.tmdb_id) > 0
                ? Number(event.tmdb_id) === Number(draw.tmdb_id)
                : event.source_draw_event_id === draw.id
            ));
            const rating = entries.map((event) => this.ratingFor(memberId, event)).find((value) => value != null);
            return rating == null ? [] : [{ memberId, rating }];
          });
          const callerRated = rated.some((row) => row.memberId === userId);
          rated.forEach(({ memberId, rating }) => {
            const profile = this.state.profiles.find((row) => row.id === memberId);
            rows.push({
              draw_event_id: draw.id,
              user_id: memberId,
              display_name: profile?.display_name ?? null,
              rating: memberId === userId || callerRated ? rating : null,
              is_self: memberId === userId,
            });
          });
        });
      await fulfillJson(route, rows);
      return true;
    }

    return false;
  }

  // The one-night mix: friends' copies are bowl_movies rows marked with
  // `mix_guest_id`, and `mixGuests` says who is visiting until when.
  purgeMix(bowlId) {
    const now = Date.now();
    this.state.mixGuests ||= [];
    const live = (guest) => Date.parse(guest.expires_at) > now;
    const here = new Set(this.state.mixGuests.filter((g) => g.bowl_id === bowlId && live(g)).map((g) => g.user_id));
    this.state.bowl_movies = this.state.bowl_movies.filter((row) =>
      !(row.bowl_id === bowlId && row.mix_guest_id && !row.drawn_at && !here.has(row.mix_guest_id)));
    this.state.mixGuests = this.state.mixGuests.filter((g) => g.bowl_id !== bowlId || live(g));
  }

  async handleMixRpc(route, rpcName, args) {
    this.state.mixGuests ||= [];
    this.state.mixLinks ||= {};
    const userId = this.state.currentUser?.id;
    const later = () => new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const bowlForToken = (token) => this.state.bowls.find((bowl) => this.state.mixLinks[bowl.id] === token);
    const profileName = (id) => this.state.profiles.find((p) => p.id === id)?.display_name || null;

    if (rpcName === "get_bowl_mix") {
      this.purgeMix(args.p_bowl_id);
      await fulfillJson(route, this.state.mixGuests.filter((g) => g.bowl_id === args.p_bowl_id).map((g) => ({
        user_id: g.user_id,
        display_name: profileName(g.user_id),
        expires_at: g.expires_at,
        movie_count: this.state.bowl_movies.filter((row) => row.bowl_id === args.p_bowl_id
          && row.mix_guest_id === g.user_id && !row.drawn_at).length,
        joined_at: g.joined_at || null,
      })));
      return true;
    }
    if (rpcName === "get_bowl_mix_seen_movie_ids") {
      const away = new Set(args.p_away_user_ids || []);
      const guests = this.state.mixGuests.filter((g) => g.bowl_id === args.p_bowl_id && !away.has(g.user_id));
      const members = this.state.bowl_members.filter((m) => m.bowl_id === args.p_bowl_id).map((m) => m.user_id);
      const room = new Set([...members.filter((id) => !away.has(id)), ...guests.map((g) => g.user_id), userId]);
      const since = new Date();
      since.setFullYear(since.getFullYear() - 1);
      const from = since.toISOString().slice(0, 10);
      await fulfillJson(route, guests.length === 0 ? [] : this.state.bowl_movies
        .filter((row) => row.bowl_id === args.p_bowl_id && !row.drawn_at)
        .filter((row) => this.state.user_watch_events.some((event) => room.has(event.user_id)
          && event.user_id !== row.added_by && event.tmdb_id === row.tmdb_id && event.watched_on >= from))
        .map((row) => row.id));
      return true;
    }
    if (rpcName === "get_bowl_mix_link") {
      this.state.mixLinks[args.p_bowl_id] ||= `mix-${args.p_bowl_id}`;
      await fulfillJson(route, [{ token: this.state.mixLinks[args.p_bowl_id], expires_at: later() }]);
      return true;
    }
    if (rpcName === "get_bowl_mix_invite") {
      const bowl = bowlForToken(args.p_token);
      if (!bowl) {
        await fulfillJson(route, { code: "P0001", message: "This code has expired. Ask for a new one." }, 400);
        return true;
      }
      const isMember = bowl.owner_id === userId
        || this.state.bowl_members.some((m) => m.bowl_id === bowl.id && m.user_id === userId);
      const guest = this.state.mixGuests.find((g) => g.bowl_id === bowl.id && g.user_id === userId);
      await fulfillJson(route, [{
        bowl_id: bowl.id,
        bowl_name: bowl.name,
        bowl_emoji: bowl.emoji || null,
        host_name: profileName(bowl.owner_id),
        is_member: isMember,
        joined_bowl_ids: guest ? guest.source_bowl_ids : null,
      }]);
      return true;
    }
    if (rpcName === "join_bowl_mix") {
      const bowl = bowlForToken(args.p_token);
      if (!bowl) {
        await fulfillJson(route, { code: "P0001", message: "This code has expired. Ask for a new one." }, 400);
        return true;
      }
      this.joinMix(bowl.id, userId, args.p_source_bowl_ids || []);
      await fulfillJson(route, this.state.bowl_movies.filter((row) => row.bowl_id === bowl.id
        && row.mix_guest_id === userId && !row.drawn_at).length);
      return true;
    }
    if (rpcName === "leave_bowl_mix") {
      this.state.bowl_movies = this.state.bowl_movies.filter((row) =>
        !(row.bowl_id === args.p_bowl_id && row.mix_guest_id === userId && !row.drawn_at));
      this.state.mixGuests = this.state.mixGuests.filter((g) => !(g.bowl_id === args.p_bowl_id && g.user_id === userId));
      await fulfillJson(route, 0);
      return true;
    }
    if (rpcName === "settle_bowl_mix_draw") {
      const drawEvent = this.state.bowl_draw_events.find(
        (row) => row.source_bowl_movie_id === args.p_bowl_movie_id && !row.returned_at
      );
      const away = new Set(args.p_away_user_ids || []);
      let added = 0;
      if (drawEvent) {
        const drawerRow = this.state.user_watch_events.find((row) => row.source_draw_event_id === drawEvent.id);
        this.state.mixGuests
          .filter((g) => g.bowl_id === drawEvent.bowl_id && !away.has(g.user_id))
          .forEach((g) => {
            if (this.state.user_watch_events.some((row) => row.source_draw_event_id === drawEvent.id && row.user_id === g.user_id)) return;
            this.state.user_watch_events.push({
              ...(drawerRow || {}),
              id: nextId(this.state, "watch", "user_watch_events"),
              user_id: g.user_id,
              source_draw_event_id: drawEvent.id,
            });
            added += 1;
          });
      }
      this.state.mixSettled = [...(this.state.mixSettled || []), { bowlMovieId: args.p_bowl_movie_id, away: [...away] }];
      await fulfillJson(route, added);
      return true;
    }
    return false;
  }

  // What join_bowl_mix does: the friend's own undrawn slips from the bowls
  // they chose, one per title, leaving out titles the bowl already holds.
  joinMix(bowlId, userId, sourceBowlIds, { minutes = 30 } = {}) {
    this.state.mixGuests ||= [];
    this.state.bowl_movies = this.state.bowl_movies.filter((row) =>
      !(row.bowl_id === bowlId && row.mix_guest_id === userId && !row.drawn_at));
    const inBowl = new Set(this.state.bowl_movies.filter((row) => row.bowl_id === bowlId && !row.drawn_at).map((row) => row.tmdb_id));
    const name = this.state.profiles.find((p) => p.id === userId)?.display_name || null;
    this.state.bowl_movies
      .filter((row) => sourceBowlIds.includes(row.bowl_id) && row.added_by === userId && !row.drawn_at && !row.mix_guest_id)
      .forEach((row) => {
        if (inBowl.has(row.tmdb_id)) return;
        inBowl.add(row.tmdb_id);
        this.state.bowl_movies.push({
          ...row,
          id: `mix-${bowlId}-${row.id}`,
          bowl_id: bowlId,
          note: null,
          is_pinned: false,
          added_by_name: name,
          mix_guest_id: userId,
          added_at: new Date().toISOString(),
        });
      });
    this.state.mixGuests = this.state.mixGuests.filter((g) => !(g.bowl_id === bowlId && g.user_id === userId));
    this.state.mixGuests.push({
      bowl_id: bowlId,
      user_id: userId,
      source_bowl_ids: sourceBowlIds,
      joined_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + minutes * 60 * 1000).toISOString(),
    });
  }

  async handleRpc(route, rpcName, args) {
    if (await this.handleWatchShareRpc(route, rpcName, args)) return;
    if (await this.handleRatingRpc(route, rpcName, args)) return;
    if (await this.handleMixRpc(route, rpcName, args)) return;
    if (await this.handleImportRpc(route, rpcName, args)) return;

    if (rpcName === "get_my_bowl_context" || rpcName === "set_my_default_bowl") {
      if (rpcName === "set_my_default_bowl") {
        if (!this.accessibleBowlRows().some((bowl) => bowl.id === args.p_bowl_id)) {
          await fulfillJson(route, { code: "42501", message: "That bowl is no longer available." }, 403);
          return;
        }
        this.state.defaults ||= {};
        this.state.defaults[this.state.currentUser.id] = args.p_bowl_id;
      }
      await fulfillJson(route, this.resolveDefault());
      return;
    }

    if (rpcName === "create_owned_bowl") {
      const userId = this.state.currentUser.id;
      let bowl = this.state.bowls.find((row) => row.id === args.p_bowl_id && row.owner_id === userId);
      if (!bowl) {
        const now = new Date().toISOString();
        bowl = {
          id: args.p_bowl_id,
          owner_id: userId,
          name: String(args.p_name || "").trim(),
          created_at: now,
          updated_at: now,
          draw_access_mode: "all_members",
          draw_method: "person_first",
          kind: args.p_kind || "movies",
          emoji: args.p_kind === "anything" ? (args.p_emoji || "\u2728") : null,
        };
        this.state.bowls.push(bowl);
      }
      if (!this.state.bowl_members.some((member) => member.bowl_id === bowl.id && member.user_id === userId)) {
        this.state.bowl_members.push({
          id: nextId(this.state, "member", "bowl_members"),
          bowl_id: bowl.id,
          user_id: userId,
          role: "Owner",
        });
      }
      this.resolveDefault(userId);
      await fulfillJson(route, bowl);
      return;
    }

    if (rpcName === "accept_bowl_invite") {
      const email = String(this.state.currentUser.email || "").trim().toLowerCase();
      const invite = this.state.bowl_invites.find((row) => row.token === args.p_token
        && String(row.invited_email || "").trim().toLowerCase() === email);
      if (!invite) {
        await fulfillJson(route, { code: "P0001", message: "This invite is no longer available. It may have been used already, or it was sent to a different account." }, 400);
        return;
      }
      // Membership and finalization land together, as the RPC guarantees.
      if (!this.state.bowl_members.some((member) => member.bowl_id === invite.bowl_id
        && member.user_id === this.state.currentUser.id)) {
        this.state.bowl_members.push({ bowl_id: invite.bowl_id, user_id: this.state.currentUser.id, role: "Member" });
      }
      invite.accepted_at ||= new Date().toISOString();
      await fulfillJson(route, invite.bowl_id);
      return;
    }

    if (rpcName === "get_my_bowls_with_counts") {
      const rows = this.state.bowls.map((bowl) => ({
        ...bowl,
        remaining_count: this.state.bowl_movies.filter(
          (movie) => movie.bowl_id === bowl.id && movie.drawn_at == null
        ).length,
        member_count: new Set(
          this.state.bowl_members
            .filter((member) => member.bowl_id === bowl.id)
            .map((member) => member.user_id)
        ).size,
        last_activity_at: bowl.updated_at || bowl.created_at || null,
      }));
      await fulfillJson(route, rows);
      return;
    }

    if (rpcName === "get_bowl_profile_directory") {
      const bowl = this.state.bowls.find((row) => row.id === args.p_bowl_id);
      const userIds = new Set([
        bowl?.owner_id,
        ...this.state.bowl_members
          .filter((member) => member.bowl_id === args.p_bowl_id)
          .map((member) => member.user_id),
      ]);
      const rows = this.state.profiles
        .filter((profile) => userIds.has(profile.id))
        .map((profile) => ({ user_id: profile.id, display_name: profile.display_name ?? null }));
      await fulfillJson(route, rows);
      return;
    }

    // The dashboard asks for this as soon as a bowl opens, before its titles
    // are known. The fake holds no nightly metadata cache, so every bowl
    // answers the way a freshly seeded one would: nothing cached yet.
    if (rpcName === "get_bowl_filter_metadata") {
      await fulfillJson(route, []);
      return;
    }

    if (rpcName === "get_my_invite_sender_directory") {
      await fulfillJson(
        route,
        this.state.profiles.map((profile) => ({
          user_id: profile.id,
          display_name: profile.display_name ?? null,
        }))
      );
      return;
    }

    // The install without its limits: the database suites hold those. This
    // only has to put a pack's titles in the bowl the way the real one does.
    if (rpcName === "install_bowl_starter_pack") {
      const bowl = this.state.bowls.find((row) => row.id === args.p_bowl_id);
      const now = new Date().toISOString();
      const inserted = (args.p_movies || []).map((movie) => {
        const row = {
          ...movie,
          id: nextId(this.state, "movie", "bowl_movies"),
          bowl_id: args.p_bowl_id,
          added_by: null,
          added_by_name: args.p_pack_name,
          starter_pack: args.p_pack_slug,
          added_at: now,
          drawn_at: null,
          drawn_by: null,
        };
        this.state.bowl_movies.push(row);
        return row.id;
      });
      if (bowl && !bowl.starter_pack) {
        bowl.starter_pack = args.p_pack_slug;
        bowl.starter_pack_installed_at = now;
      }
      await fulfillJson(route, { inserted, already_in_bowl: [], already_drawn: [], over_limit: [] });
      return;
    }

    if (rpcName === "draw_bowl_movie" || rpcName === "draw_bowl_movie_by_rotation") {
      const rotation = rpcName === "draw_bowl_movie_by_rotation" ? this.state.rotationDraw : null;
      const selectedId = rotation?.bowl_movie_id || args.p_bowl_movie_id;
      const movie = this.state.bowl_movies.find((row) => row.id === selectedId);
      if (!movie || movie.drawn_at) {
        await fulfillJson(route, { message: "Movie is no longer available", code: "P0001" }, 400);
        return;
      }
      if (rotation && (movie.bowl_id !== args.p_bowl_id || !args.p_candidate_movie_ids?.includes(movie.id))) {
        await fulfillJson(route, { message: "Eligible movie pool changed", code: "P0001" }, 400);
        return;
      }
      const now = new Date().toISOString();
      const watchedOn = formatCalendarDateAtTimeZone(now, args.p_watched_timezone || "UTC");
      movie.drawn_at = now;
      movie.drawn_by = this.state.currentUser.id;
      const drawEvent = {
        ...movie,
        id: nextId(this.state, "draw", "bowl_draw_events"),
        source_bowl_movie_id: movie.id,
        drawn_at: now,
        drawn_by: this.state.currentUser.id,
        returned_at: null,
      };
      this.state.bowl_draw_events.push(drawEvent);

      const bowl = this.state.bowls.find((row) => row.id === movie.bowl_id);
      const participantIds = new Set([
        bowl?.owner_id,
        ...this.state.bowl_members
          .filter((member) => member.bowl_id === movie.bowl_id)
          .map((member) => member.user_id),
      ]);
      // Only a movie bowl's draw writes personal watch history.
      participantIds.forEach((userId) => {
        if (!userId || (bowl?.kind && bowl.kind !== "movies")) return;
        this.state.user_watch_events.push({
          id: nextId(this.state, "watch", "user_watch_events"),
          user_id: userId,
          source_draw_event_id: drawEvent.id,
          source_kind: "bowl_draw",
          bowl_name: bowl?.name || "Movie Bowl",
          tmdb_id: movie.tmdb_id,
          title: movie.title,
          poster_path: movie.poster_path || null,
          release_date: movie.release_date || null,
          runtime: movie.runtime || null,
          genres: movie.genres || [],
          overview: movie.overview || null,
          note: movie.note || null,
          personal_note: null,
          watched_on: watchedOn,
          created_at: now,
          updated_at: now,
        });
      });
      await fulfillJson(route, rotation ? [{ ...rotation, draw_event_id: drawEvent.id, drawn_at: now }] : null);
      return;
    }

    if (rpcName === "record_solo_draw") {
      const movie = this.state.bowl_movies.find(
        (row) =>
          row.id === args.p_bowl_movie_id &&
          row.added_by === this.state.currentUser.id &&
          !row.drawn_at
      );
      if (!movie) {
        await fulfillJson(
          route,
          { message: "This movie is no longer available to draw.", code: "P0001" },
          400
        );
        return;
      }

      // Replay returns the original entry, as the real RPC does.
      const existing = this.state.user_watch_events.find(
        (row) =>
          row.user_id === this.state.currentUser.id && row.request_id === args.p_request_id
      );
      if (existing) {
        await fulfillJson(route, existing);
        return;
      }

      const now = new Date().toISOString();
      const bowl = this.state.bowls.find((row) => row.id === movie.bowl_id);
      // A solo draw changes no bowl: the slip keeps its drawn_at and its pin.
      const event = {
        id: nextId(this.state, "watch", "user_watch_events"),
        user_id: this.state.currentUser.id,
        source_draw_event_id: null,
        source_kind: "solo_draw",
        source_bowl_movie_id: movie.id,
        source_bowl_id: movie.bowl_id,
        request_id: args.p_request_id,
        bowl_name: bowl?.name || "Movie Bowl",
        tmdb_id: movie.tmdb_id,
        title: movie.title,
        poster_path: movie.poster_path || null,
        release_date: movie.release_date || null,
        runtime: movie.runtime || null,
        genres: movie.genres || [],
        overview: movie.overview || null,
        note: movie.note || null,
        personal_note: null,
        watched_on: formatCalendarDateAtTimeZone(now, args.p_watched_timezone || "UTC"),
        created_at: now,
        updated_at: now,
      };
      this.state.user_watch_events.push(event);

      // Opt-in: the same transaction takes the caller's own undrawn copies of
      // the title out of every bowl they can reach, keeping what it removed so
      // undo can put it back.
      const profile = this.state.profiles.find((row) => row.id === this.state.currentUser.id);
      if (profile?.remove_from_bowls_on_solo_draw) {
        const reachableBowlIds = this.state.bowls
          .filter(
            (row) =>
              row.owner_id === this.state.currentUser.id ||
              this.state.bowl_members.some(
                (member) =>
                  member.bowl_id === row.id && member.user_id === this.state.currentUser.id
              )
          )
          .map((row) => row.id);
        const doomed = this.state.bowl_movies.filter(
          (row) =>
            row.added_by === this.state.currentUser.id &&
            !row.added_by_name &&
            !row.added_via_link_id &&
            !row.drawn_at &&
            reachableBowlIds.includes(row.bowl_id) &&
            (row.id === movie.id || (Number(movie.tmdb_id) > 0 && row.tmdb_id === movie.tmdb_id))
        );

        for (const copy of doomed) {
          this.state.solo_draw_removed_copies.push({
            watch_event_id: event.id,
            bowl_movie_id: copy.id,
            user_id: this.state.currentUser.id,
            bowl_id: copy.bowl_id,
            bowl_name: this.state.bowls.find((row) => row.id === copy.bowl_id)?.name || "Movie Bowl",
            tmdb_id: copy.tmdb_id,
            title: copy.title,
            poster_path: copy.poster_path || null,
            release_date: copy.release_date || null,
            runtime: copy.runtime || null,
            genres: copy.genres || [],
            overview: copy.overview || null,
            note: copy.note || null,
            is_pinned: copy.is_pinned === true,
            added_at: copy.added_at || now,
            snapshot_at: copy.snapshot_at || null,
            removed_at: now,
          });
        }

        this.state.bowl_movies = this.state.bowl_movies.filter(
          (row) => !doomed.some((copy) => copy.id === row.id)
        );
      }

      await fulfillJson(route, event);
      return;
    }

    if (rpcName === "mark_own_bowl_movie_watched") {
      const me = this.state.currentUser.id;
      const movie = this.state.bowl_movies.find(
        (row) => row.id === args.p_bowl_movie_id && row.added_by === me && !row.drawn_at
      );
      if (!movie) {
        await fulfillJson(route, { message: "This movie is no longer available to mark as watched.", code: "P0001" }, 400);
        return;
      }
      const now = new Date().toISOString();
      const isToday = args.p_watched_on === formatCalendarDateAtTimeZone(now, args.p_watched_timezone || "UTC");
      const bowlName = this.state.bowls.find((row) => row.id === movie.bowl_id)?.name || "Movie Bowl";
      const watched = {
        bowl_name: bowlName, tmdb_id: movie.tmdb_id, title: movie.title,
        poster_path: movie.poster_path || null, release_date: movie.release_date || null,
        runtime: movie.runtime || null, genres: movie.genres || [], overview: movie.overview || null,
        note: movie.note || null, personal_note: null, watched_on: args.p_watched_on,
        marked_watched: true, created_at: now, updated_at: now,
      };
      let entry;
      if (args.p_with_user_ids.length === 0) {
        entry = {
          ...watched, id: nextId(this.state, "watch", "user_watch_events"), user_id: me,
          source_draw_event_id: null, source_kind: "solo_draw", source_bowl_movie_id: null,
          source_bowl_id: movie.bowl_id, request_id: args.p_request_id,
        };
        this.state.user_watch_events.push(entry);
        this.state.solo_draw_removed_copies.push({
          ...movie, watch_event_id: entry.id, bowl_movie_id: movie.id, user_id: me, bowl_name: bowlName, removed_at: now,
        });
        this.state.bowl_movies = this.state.bowl_movies.filter((row) => row !== movie);
      } else {
        movie.drawn_at = isToday ? now : `${args.p_watched_on}T12:00:00.000Z`;
        movie.drawn_by = me;
        const drawEvent = {
          ...movie, id: nextId(this.state, "draw", "bowl_draw_events"), source_bowl_movie_id: movie.id,
          returned_at: null, marked_watched: true,
        };
        this.state.bowl_draw_events.push(drawEvent);
        for (const userId of [me, ...args.p_with_user_ids]) {
          const row = {
            ...watched, id: nextId(this.state, "watch", "user_watch_events"), user_id: userId,
            source_draw_event_id: drawEvent.id, source_kind: "bowl_draw",
          };
          this.state.user_watch_events.push(row);
          if (userId === me) entry = row;
        }
      }
      if (args.p_rating != null) {
        this.state.user_movie_ratings.push({ user_id: me, tmdb_id: movie.tmdb_id, watch_event_id: null, rating: args.p_rating });
      }
      await fulfillJson(route, entry);
      return;
    }

    if (rpcName === "undo_own_bowl_movie_watched") {
      const entry = this.state.user_watch_events.find((row) => row.id === args.p_watch_event_id && row.marked_watched);
      const drawEvent = this.state.bowl_draw_events.find((row) => row.id === entry?.source_draw_event_id);
      if (!drawEvent) {
        await this.handleRpc(route, "undo_solo_draw", { p_event_id: args.p_watch_event_id });
        return;
      }
      const movie = this.state.bowl_movies.find((row) => row.id === drawEvent.source_bowl_movie_id);
      movie.drawn_at = null;
      movie.drawn_by = null;
      this.state.bowl_draw_events = this.state.bowl_draw_events.filter((row) => row !== drawEvent);
      this.state.user_watch_events = this.state.user_watch_events.filter((row) => row.source_draw_event_id !== drawEvent.id);
      this.state.user_movie_ratings = this.state.user_movie_ratings.filter((row) => row.tmdb_id !== drawEvent.tmdb_id);
      await fulfillJson(route, { restored: 1, skipped: [] });
      return;
    }

    if (rpcName === "undo_solo_draw") {
      const event = this.state.user_watch_events.find(
        (row) =>
          row.id === args.p_event_id &&
          row.user_id === this.state.currentUser.id &&
          row.source_kind === "solo_draw"
      );
      if (!event) {
        await fulfillJson(
          route,
          { message: "This solo draw is no longer available to undo.", code: "P0001" },
          400
        );
        return;
      }

      if (Date.now() - new Date(event.created_at).getTime() > 2 * 60 * 60 * 1000) {
        await fulfillJson(
          route,
          { message: "This draw can no longer be undone.", code: "P0001" },
          400
        );
        return;
      }

      const snapshots = this.state.solo_draw_removed_copies.filter(
        (row) => row.watch_event_id === event.id
      );
      const skipped = [];
      let restored = 0;

      for (const snapshot of snapshots) {
        const bowlIsGone = !this.state.bowls.some((row) => row.id === snapshot.bowl_id);
        const placeIsTaken = this.state.bowl_movies.some(
          (row) =>
            row.id === snapshot.bowl_movie_id ||
            (row.bowl_id === snapshot.bowl_id &&
              !row.drawn_at &&
              Number(snapshot.tmdb_id) > 0 &&
              row.tmdb_id === snapshot.tmdb_id)
        );

        if (bowlIsGone || placeIsTaken) {
          skipped.push({
            bowl_name: snapshot.bowl_name,
            title: snapshot.title,
            reason: bowlIsGone ? "bowl_gone" : "already_added",
          });
          continue;
        }

        this.state.bowl_movies.push({
          id: snapshot.bowl_movie_id,
          bowl_id: snapshot.bowl_id,
          added_by: this.state.currentUser.id,
          added_by_name: null,
          added_via_link_id: null,
          tmdb_id: snapshot.tmdb_id,
          title: snapshot.title,
          poster_path: snapshot.poster_path,
          release_date: snapshot.release_date,
          runtime: snapshot.runtime,
          genres: snapshot.genres,
          overview: snapshot.overview,
          note: snapshot.note,
          is_pinned: snapshot.is_pinned,
          added_at: snapshot.added_at,
          snapshot_at: snapshot.snapshot_at,
          drawn_at: null,
          drawn_by: null,
        });
        restored += 1;
      }

      this.state.solo_draw_removed_copies = this.state.solo_draw_removed_copies.filter(
        (row) => row.watch_event_id !== event.id
      );
      this.state.user_watch_events = this.state.user_watch_events.filter(
        (row) => row.id !== event.id
      );

      await fulfillJson(route, { restored, skipped });
      return;
    }

    if (rpcName === "set_own_bowl_movie_pin") {
      const movie = this.state.bowl_movies.find((row) =>
        row.id === args.p_bowl_movie_id && row.added_by === this.state.currentUser.id &&
        !row.drawn_at && !row.added_by_name && !row.added_via_link_id
      );
      if (!movie) {
        await fulfillJson(route, { message: "This movie is no longer available to pin.", code: "P0001" }, 400);
        return;
      }
      if (args.p_pinned) {
        for (const row of this.state.bowl_movies) {
          if (row.bowl_id === movie.bowl_id && row.added_by === movie.added_by && !row.drawn_at) {
            row.is_pinned = false;
          }
        }
      }
      movie.is_pinned = args.p_pinned;
      await fulfillJson(route, movie);
      return;
    }

    if (rpcName === "remove_own_bowl_movie") {
      const movie = this.state.bowl_movies.find(
        (row) =>
          row.id === args.p_bowl_movie_id &&
          row.bowl_id === args.p_bowl_id &&
          row.added_by === this.state.currentUser.id &&
          !row.drawn_at
      );
      if (!movie) {
        await fulfillJson(
          route,
          { message: "This movie is no longer available to remove.", code: "P0001" },
          400
        );
        return;
      }
      const bowl = this.state.bowls.find((row) => row.id === movie.bowl_id);
      if (movie.claimed_from_starter_pack && movie.claimed_from_starter_pack === bowl?.starter_pack) {
        Object.assign(movie, {
          added_by: null,
          added_by_name: movie.claimed_from_starter_pack_name,
          starter_pack: movie.claimed_from_starter_pack,
          claimed_from_starter_pack: null,
          claimed_from_starter_pack_name: null,
          note: null,
          is_pinned: false,
        });
        await fulfillJson(route, { id: movie.id, returned_to_pack: true, movie });
        return;
      }
      this.state.bowl_movies = this.state.bowl_movies.filter((row) => row !== movie);
      await fulfillJson(route, { id: movie.id, returned_to_pack: false, movie: null });
      return;
    }

    // The claim without its locking: a pack slip of this title becomes the
    // caller's, in place, remembering the pack it came from.
    if (rpcName === "claim_bowl_starter_pack_movie") {
      const movie = this.state.bowl_movies.find(
        (row) =>
          row.bowl_id === args.p_bowl_id &&
          Number(row.tmdb_id) === Number(args.p_tmdb_id) &&
          row.starter_pack &&
          !row.drawn_at
      );
      if (!movie) {
        await fulfillJson(route, { message: "This title is no longer in the pack.", code: "P0001" }, 400);
        return;
      }
      Object.assign(movie, {
        added_by: this.state.currentUser.id,
        claimed_from_starter_pack: movie.starter_pack,
        claimed_from_starter_pack_name: movie.added_by_name,
        added_by_name: null,
        starter_pack: null,
        note: args.p_note ?? null,
      });
      await fulfillJson(route, [movie]);
      return;
    }

    if (rpcName === "update_own_bowl_movie_note") {
      const movie = this.state.bowl_movies.find(
        (row) =>
          row.id === args.p_bowl_movie_id &&
          row.added_by === this.state.currentUser.id &&
          !row.added_by_name &&
          !row.drawn_at
      );
      if (!movie) {
        await fulfillJson(
          route,
          { message: "This movie comment is no longer available to edit.", code: "P0001" },
          400
        );
        return;
      }
      movie.note = String(args.p_note || "").trim() || null;
      await fulfillJson(route, movie);
      return;
    }

    if (rpcName === "update_own_watch_event_note") {
      const event = this.state.user_watch_events.find(
        (row) => row.id === args.p_event_id && row.user_id === this.state.currentUser.id
      );
      if (!event) {
        await fulfillJson(
          route,
          { message: "This history entry is no longer available.", code: "P0001" },
          400
        );
        return;
      }
      event.personal_note = String(args.p_note || "").trim() || null;
      event.updated_at = new Date().toISOString();
      await fulfillJson(route, event);
      return;
    }

    if (rpcName === "remove_bowl_draw_from_history") {
      const drawEvent = this.state.bowl_draw_events.find(
        (row) => row.id === args.p_draw_event_id
      );
      if (!drawEvent) {
        await fulfillJson(
          route,
          { message: "This draw is no longer in the bowl's watched history.", code: "P0001" },
          400
        );
        return;
      }
      const bowl = this.state.bowls.find((row) => row.id === drawEvent.bowl_id);
      if (!bowl || bowl.owner_id !== this.state.currentUser.id) {
        await fulfillJson(
          route,
          { message: "Only the bowl owner can remove a movie from its watched history.", code: "42501" },
          403
        );
        return;
      }
      // Personal history is left alone on purpose, as the database does.
      if (!drawEvent.removed_at) {
        drawEvent.removed_at = new Date().toISOString();
        drawEvent.removed_by = this.state.currentUser.id;
      }
      await fulfillJson(route, null);
      return;
    }

    // The same ranking the rotation draw uses -- never drawn first, then least
    // recently drawn, a recorded turn before the slip's contributor -- with
    // ties broken by key, as the database does for this read.
    if (rpcName === "get_bowl_rotation_queue") {
      const bowl = this.state.bowls.find((row) => row.id === args.p_bowl_id);
      const bucketOf = (row) => {
        if (row.starter_pack) return null;
        if (row.added_by) return `user:${row.added_by}`;
        const name = String(row.added_by_name || "").trim();
        return name ? `guest:${name.toLowerCase()}` : "guest:Link Guest";
      };
      const candidates = new Set(args.p_candidate_movie_ids || []);
      const buckets = bowl?.draw_method === "rotation"
        ? [...new Set(this.state.bowl_movies
          .filter((movie) => movie.bowl_id === args.p_bowl_id && !movie.drawn_at && candidates.has(movie.id))
          .map(bucketOf)
          .filter(Boolean))]
        : [];
      const lastDrawn = new Map();
      this.state.bowl_draw_events
        .filter((event) => event.bowl_id === args.p_bowl_id)
        .forEach((event) => {
          const key = event.turn_bucket_key || bucketOf(event);
          if (!key) return;
          if (!lastDrawn.has(key) || lastDrawn.get(key) < event.drawn_at) lastDrawn.set(key, event.drawn_at);
        });
      const rows = buckets
        .map((key) => ({ bucket_key: key, never_drawn: !lastDrawn.has(key), at: lastDrawn.get(key) || "" }))
        .sort((a, b) => (a.at === b.at ? a.bucket_key.localeCompare(b.bucket_key) : a.at < b.at ? -1 : 1))
        .map(({ bucket_key, never_drawn }) => ({ bucket_key, never_drawn }));
      await fulfillJson(route, rows);
      return;
    }

    if (rpcName === "leave_away_members_out_of_draw") {
      const drawEvent = this.state.bowl_draw_events.find(
        (row) => row.source_bowl_movie_id === args.p_bowl_movie_id && !row.returned_at
      );
      const away = new Set(args.p_away_user_ids || []);
      const before = this.state.user_watch_events.length;
      if (drawEvent) {
        this.state.user_watch_events = this.state.user_watch_events.filter(
          (event) => !(event.source_draw_event_id === drawEvent.id && away.has(event.user_id))
        );
      }
      await fulfillJson(route, before - this.state.user_watch_events.length);
      return;
    }

    if (rpcName === "return_bowl_draw_to_bowl") {
      const drawEvent = this.state.bowl_draw_events.find(
        (row) => row.id === args.p_draw_event_id
      );
      if (!drawEvent) {
        await fulfillJson(route, { message: "Draw event not found", code: "P0001" }, 400);
        return;
      }
      const returnedAt = new Date();
      const drawnAt = new Date(drawEvent.drawn_at);
      if (
        !Number.isNaN(drawnAt.getTime()) &&
        returnedAt.getTime() > drawnAt.getTime() + 2 * 60 * 60 * 1000
      ) {
        await fulfillJson(
          route,
          {
            message:
              "This draw is too old to move back to the bowl. Add the movie again instead.",
            code: "P0001",
          },
          400
        );
        return;
      }
      drawEvent.returned_at = returnedAt.toISOString();
      const movie = this.state.bowl_movies.find(
        (row) => row.id === drawEvent.source_bowl_movie_id
      );
      if (movie) {
        movie.drawn_at = null;
        movie.drawn_by = null;
      }
      this.state.user_watch_events = this.state.user_watch_events.filter(
        (row) =>
          row.source_draw_event_id !== drawEvent.id || row.source_kind !== "bowl_draw"
      );
      await fulfillJson(route, null);
      return;
    }

    await this.unhandled(route, `Unhandled Supabase RPC ${rpcName}`);
  }

  // A Phoenix server as far as realtime-js speaks to it (vsn 2.0.0): joins,
  // heartbeats, presence, and broadcasts, which the client sends binary and
  // this relays to every other socket on the topic. Any member may join; the
  // channel's policies are asserted in supabase/tests/, not here.
  handleRealtime(ws) {
    const socket = { ws, topics: new Map() };
    const hub = this.realtime;
    hub.sockets.add(socket);

    const send = (joinRef, ref, topic, event, payload) =>
      ws.send(JSON.stringify([joinRef, ref, topic, event, payload]));
    const reply = (joinRef, ref, topic, response = {}) =>
      send(joinRef, ref, topic, "phx_reply", { status: "ok", response });
    const peersOn = (topic) => Array.from(hub.sockets).filter((peer) => peer.topics.has(topic));
    const presenceEntry = (membership) => ({
      metas: [{ phx_ref: membership.phxRef, ...membership.meta }],
    });
    const announcePresence = (topic, key, membership, kind) => {
      const diff = { joins: {}, leaves: {} };
      diff[kind][key] = presenceEntry(membership);
      peersOn(topic).forEach((peer) => {
        const joined = peer.topics.get(topic);
        peer.ws.send(JSON.stringify([joined.joinRef, null, topic, "presence_diff", diff]));
      });
    };
    const leave = (topic) => {
      const membership = socket.topics.get(topic);
      if (!membership) return;
      socket.topics.delete(topic);
      if (membership.meta) announcePresence(topic, membership.key, membership, "leaves");
    };

    ws.onMessage((message) => {
      if (typeof message !== "string") {
        const broadcast = decodeUserBroadcastPush(message);
        if (!broadcast) return;
        hub.broadcasts.push({ topic: broadcast.topic, event: broadcast.event, payload: broadcast.payload });
        peersOn(broadcast.topic)
          .filter((peer) => peer !== socket)
          .forEach((peer) => peer.ws.send(JSON.stringify([
            null,
            null,
            broadcast.topic,
            "broadcast",
            { type: "broadcast", event: broadcast.event, payload: broadcast.payload },
          ])));
        if (broadcast.ref) reply(broadcast.joinRef || null, broadcast.ref, broadcast.topic);
        return;
      }

      const [joinRef, ref, topic, event, payload] = JSON.parse(message);
      if (event === "phx_join") {
        const key = `presence-${hub.nextRef++}`;
        socket.topics.set(topic, { joinRef, key, meta: null, phxRef: null });
        reply(joinRef, ref, topic);
        const state = {};
        peersOn(topic).forEach((peer) => {
          const joined = peer.topics.get(topic);
          if (joined.meta) state[joined.key] = presenceEntry(joined);
        });
        send(joinRef, null, topic, "presence_state", state);
        return;
      }
      if (event === "presence") {
        const membership = socket.topics.get(topic);
        if (membership) {
          if (payload?.event === "track") {
            if (membership.meta) announcePresence(topic, membership.key, membership, "leaves");
            membership.meta = payload.payload || {};
            membership.phxRef = String(hub.nextRef++);
            announcePresence(topic, membership.key, membership, "joins");
          } else if (payload?.event === "untrack" && membership.meta) {
            announcePresence(topic, membership.key, membership, "leaves");
            membership.meta = null;
          }
        }
        if (ref) reply(joinRef, ref, topic);
        return;
      }
      if (event === "phx_leave") {
        leave(topic);
        if (ref) reply(joinRef, ref, topic);
        return;
      }
      // Heartbeats, token refreshes and anything else are acknowledged.
      if (ref) reply(joinRef, ref, topic);
    });

    ws.onClose(() => {
      Array.from(socket.topics.keys()).forEach(leave);
      hub.sockets.delete(socket);
    });
  }

  async handleAppApi(route) {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const body = request.postDataJSON?.() ?? null;
    this.requests.push({ method, pathname: url.pathname, body });

    if (url.pathname === "/api/starter-packs/candidates" && method === "GET") {
      await fulfillJson(route, { candidates: this.state.starterPackCandidates[url.searchParams.get("pack")] || [] });
      return;
    }

    if (url.pathname === "/api/starter-packs/people" && method === "GET") {
      await fulfillJson(route, { people: this.state.starterPackPeople });
      return;
    }

    if (url.pathname === "/api/provider-links/lookup" && method === "POST") {
      await fulfillJson(route, { links: this.state.providerLinks[body.id] || [] });
      return;
    }
    if (url.pathname === "/api/title-departures/lookup" && method === "POST") {
      if (body.bowlId && !Object.hasOwn(this.state.titleDepartureCache, body.id)) {
        this.state.titleDepartureFetches.push(body.id);
        this.state.titleDepartureCache[body.id] = this.state.titleDepartures[body.id] || [];
      }
      const cached = this.state.titleDepartureCache[body.id];
      await fulfillJson(route, cached ? {
        departures: cached, validUntil: new Date(Date.now() + 86400000).toISOString(),
      } : { departures: [] });
      return;
    }

    if (url.pathname === "/api/tmdb/search" && method === "GET") {
      const type = url.searchParams.get("type");
      if (type === "person") {
        await fulfillJson(route, { people: this.state.tmdbPeople });
        return;
      }
      if (type === "suggest") {
        await fulfillJson(route, { query: this.state.tmdbSuggestion });
        return;
      }
      if (type === "describe") {
        await fulfillJson(route, this.state.describedSearch || { status: "empty" });
        return;
      }
      if (type === "help") {
        const question = url.searchParams.get("query") || "";
        this.state.helpQuestions.push(question);
        await fulfillJson(route, { status: "ok", topic: this.state.helpTopics[question] || null });
        return;
      }
      if (type === "person-on-services") {
        const personId = url.searchParams.get("personId");
        await fulfillJson(route, { personId: Number(personId), movieIds: this.state.tmdbPersonOnServices[personId] || [] });
        return;
      }
      if (type === "imdb") {
        await fulfillJson(route, { movie: this.state.tmdbImdb?.[url.searchParams.get("id")] || null });
        return;
      }
      if (type === "person-movies") {
        const personId = url.searchParams.get("personId");
        const credits = this.state.tmdbPersonMovies[personId] || { acting: [], directing: [] };
        await fulfillJson(route, { personId: Number(personId), ...credits });
        return;
      }
      await fulfillJson(route, { results: this.state.tmdbSearchResults });
      return;
    }

    if (url.pathname === "/api/tmdb/movie/providers" && method === "GET") {
      await fulfillJson(route, this.state.tmdbProviders[url.searchParams.get("id")] || { results: { US: { flatrate: [], ads: [] } } });
      return;
    }

    if (url.pathname === "/api/tmdb/movie/details" && method === "GET") {
      const creditMovies = Object.values(this.state.tmdbPersonMovies).flatMap((credits) => [...credits.acting, ...credits.directing]);
      const packMovies = Object.values(this.state.starterPackCandidates).flat();
      const movie = [...this.state.tmdbSearchResults, ...creditMovies, ...packMovies].find((row) => String(row.id) === url.searchParams.get("id"));
      const wikidataId = this.state.tmdbWikidataIds[url.searchParams.get("id")] || null;
      await fulfillJson(route, { ...movie, runtime: 110, genres: [{ name: "Drama" }], overview: "A movie for the next gathering.", external_ids: { wikidata_id: wikidataId } });
      return;
    }

    if (url.pathname === "/api/tmdb/movie/warm-filter-metadata" && method === "POST") {
      await fulfillJson(route, { ok: true });
      return;
    }

    if (url.pathname === "/api/feedback" && method === "POST") {
      this.state.feedbackReports.push(body);
      await fulfillJson(route, { ok: true });
      return;
    }

    if (url.pathname === "/api/invites/send" && method === "POST") {
      const inviteCount = Array.isArray(body?.invites) ? body.invites.length : 0;
      await fulfillJson(route, {
        sent: inviteCount,
        failed: 0,
        results: (body?.invites || []).map((invite) => ({ token: invite.token, ok: true })),
      });
      return;
    }

    if (url.pathname === "/api/tv-pairing/start" && method === "POST") {
      await fulfillJson(route, {
        deviceId: "device-smoke",
        deviceSecret: "movie-bowl-smoke-device-secret",
        userCode: "ABCD-2345",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        verificationUri: "http://127.0.0.1:4173/activate-tv",
        verificationUriComplete: "http://127.0.0.1:4173/activate-tv?code=ABCD-2345",
        pollIntervalSeconds: 60,
      });
      return;
    }

    if (url.pathname.startsWith("/api/add-links/") && method === "GET") {
      const token = decodeURIComponent(url.pathname.slice("/api/add-links/".length));
      const link = this.state.addLinks[token];
      await fulfillJson(
        route,
        link || { status: "not_found", bowlName: "Movie Bowl", remainingAdds: 0 },
        link ? 200 : 404
      );
      return;
    }

    if (url.pathname === "/api/add-links/consume" && method === "POST") {
      const link = this.state.addLinks[body?.token];
      if (!link || link.remainingAdds <= 0) {
        await fulfillJson(route, { error: "Add link is exhausted.", code: "link_exhausted" }, 410);
        return;
      }
      const now = new Date().toISOString();
      const addedByName = String(body?.contributorName || link.defaultContributorName || "Link Guest").trim() || "Link Guest";
      const movie = body?.movie || {};
      // As api/add-links/consume.js reads it: a search result carries its TMDB
      // id as `id`.
      const tmdbId = Number(movie.tmdb_id ?? movie.id);
      this.state.bowl_movies.push({
        id: nextId(this.state, "movie", "bowl_movies"),
        bowl_id: link.bowlId,
        tmdb_id: Number.isInteger(tmdbId) && tmdbId > 0 ? tmdbId : -(this.state.bowl_movies.length + 1),
        title: movie.title,
        poster_path: movie.poster_path || null,
        release_date: movie.release_date || null,
        runtime: movie.runtime || null,
        genres: movie.genres || [],
        overview: movie.overview || null,
        note: String(movie.note || "").trim() || null,
        added_by: null,
        added_by_name: addedByName,
        added_at: now,
        drawn_at: null,
        drawn_by: null,
        snapshot_at: now,
      });
      link.remainingAdds -= 1;
      link.status = link.remainingAdds > 0 ? "active" : "exhausted";
      await fulfillJson(route, {
        bowlName: link.bowlName,
        remainingAdds: link.remainingAdds,
        addedByName,
      });
      return;
    }

    await this.unhandled(route, `Unhandled app API request ${method} ${url.pathname}`);
  }

  async unhandled(route, description) {
    this.unhandledRequests.push(description);
    await fulfillJson(route, { error: description }, 501);
  }
}

// realtime-js sends a broadcast as one binary frame: a kind byte (3), the
// lengths of join ref, ref, topic, event and metadata, a payload encoding byte,
// those strings, then the payload.
function decodeUserBroadcastPush(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 3) return null;
  const lengths = Array.from(bytes.slice(1, 6));
  const encoding = bytes[6];
  let offset = 7;
  const [joinRef, ref, topic, event] = lengths.slice(0, 4).map((length) => {
    const text = Buffer.from(bytes.slice(offset, offset + length)).toString("utf8");
    offset += length;
    return text;
  });
  offset += lengths[4];
  const body = Buffer.from(bytes.slice(offset)).toString("utf8");
  return { joinRef, ref, topic, event, payload: encoding === 1 ? JSON.parse(body) : body };
}

export const test = base.extend({
  backend: async ({ page }, provideBackend) => {
    const backend = new FakeBackend();
    await backend.install(page);
    await provideBackend(backend);
    expect(backend.unhandledRequests, "all external calls should be handled by the boundary fake").toEqual([]);
    expect(backend.pageErrors, "the page should not throw uncaught errors").toEqual([]);
    expect(backend.consoleErrors, "the browser console should stay error-free").toEqual([]);
  },
});

export { expect };
