import { randomUUID } from "node:crypto";
import { tmdbFetch } from "./tmdb.js";
import warmFilterMetadata from "./warmFilterMetadata.js";
import { drawFromBowl } from "./mcpDraw.js";
import { MAX_UNDRAWN_MOVIES_PER_BOWL } from "../../src/utils/appLimits.js";
import { getMovieNoteValidationError, normalizeMovieNote } from "../../src/utils/movieNote.js";
import { getContributorBucketKey, getMovieAttributionLabel, isStarterPackMovie } from "../../src/utils/drawBuckets.js";
import { MAX_SLIP_NAME_LENGTH, isSlipKind, normalizeSlipLink, normalizeTag } from "../../src/utils/slips.js";

// The connector's tools. Each one does what the app does for the same ask,
// through the same reads, inserts and RPCs, as the signed-in person: the
// database's own checks decide what is allowed, exactly as they do in the
// browser. Answers are short sentences an assistant can say aloud, with the
// same facts as structured content.

const SLIP_FIELDS = "id, bowl_id, tmdb_id, title, release_date, note, is_pinned, added_by, added_by_name, starter_pack, added_at, drawn_at, cuisine, link";
const SEARCH_RESULT_LIMIT = 8;

const bowlArgument = {
  type: "string",
  description: "The bowl's id or name, only when the person names one. Leave out otherwise to use their home bowl; don't ask which bowl.",
};

export const MCP_TOOLS = [
  {
    name: "list_bowls",
    title: "List bowls",
    description: "List the bowls this person belongs to, with which one is their home bowl and how many slips each holds.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "search_movies",
    title: "Search movies",
    description: "Find movies on TMDB by title. Returns each match's tmdb_id, title and year; pass the right tmdb_id to add_to_bowl. If several matches fit, ask which one before adding.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "The movie's title." },
        year: { type: "integer", description: "Release year, when the person said one." },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "add_to_bowl",
    title: "Add to a bowl",
    description: "Add a movie (by tmdb_id from search_movies) to a movie bowl, or a slip (by title) to an anything bowl. "
      + "Only pass a title to a movie bowl when the person wants a title TMDB does not have.",
    inputSchema: {
      type: "object",
      properties: {
        tmdb_id: { type: "integer", description: "The movie's TMDB id, from search_movies." },
        title: { type: "string", description: "A slip's text, for an anything bowl or a movie TMDB does not have." },
        bowl: bowlArgument,
        note: { type: "string", description: "Optional: why it's in the bowl, shown on the slip." },
        tag: { type: "string", description: "Optional, anything bowls only: the slip's tag." },
        link: { type: "string", description: "Optional, anything bowls only: a web link for the slip." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "draw_from_bowl",
    title: "Draw from a bowl",
    description: "Draw tonight's pick from a bowl, for real: it is recorded as watched, as a draw in the app is. "
      + "Uses the bowl's draw method and the person's saved filters, with everyone in the bowl taking part. "
      + "Only draw when the person asks to; say what was drawn and who added it.",
    inputSchema: {
      type: "object",
      properties: {
        bowl: bowlArgument,
        time_zone: { type: "string", description: "The person's IANA time zone, such as America/Chicago, so it lands on tonight's date." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  {
    name: "list_bowl",
    title: "What's in a bowl",
    description: "List this person's own slips still in a bowl (not yet drawn), plus any starter pack titles, and how many everyone else has in. "
      + "What other people added stays a surprise until it is drawn, so only their counts are returned.",
    inputSchema: {
      type: "object",
      properties: { bowl: bowlArgument },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

const answer = (text, structuredContent) => ({
  content: [{ type: "text", text }],
  ...(structuredContent ? { structuredContent } : {}),
});
const refusal = (text) => ({ content: [{ type: "text", text }], isError: true });

function yearOf(releaseDate) {
  return /^\d{4}/.test(String(releaseDate || "")) ? Number(String(releaseDate).slice(0, 4)) : null;
}

function withYear(title, releaseDate) {
  const year = yearOf(releaseDate);
  return year ? `${title} (${year})` : title;
}

async function loadContext(client) {
  const { data, error } = await client.rpc("get_my_bowl_context");
  if (error) throw error;
  return { defaultBowlId: data?.default_bowl_id || null, bowls: Array.isArray(data?.bowls) ? data.bowls : [] };
}

// An assistant hears a bowl's name far more often than its id, so either
// works; a name has to match one bowl exactly, ignoring case.
export function resolveBowl(context, requested) {
  const wanted = String(requested ?? "").trim();
  if (!wanted) {
    const home = context.bowls.find((bowl) => bowl.id === context.defaultBowlId);
    return home ? { bowl: home } : { error: "You don't have a bowl yet. Make one in Movie Bowl first." };
  }
  const byId = context.bowls.find((bowl) => bowl.id === wanted);
  if (byId) return { bowl: byId };
  const byName = context.bowls.filter((bowl) => String(bowl.name || "").trim().toLowerCase() === wanted.toLowerCase());
  if (byName.length === 1) return { bowl: byName[0] };
  const names = context.bowls.map((bowl) => bowl.name).join(", ");
  return byName.length > 1
    ? { error: `More than one bowl is called "${wanted}". Use its id from list_bowls.` }
    : { error: `No bowl called "${wanted}". Your bowls: ${names || "none"}.` };
}

async function listBowls({ client }) {
  const context = await loadContext(client);
  const bowls = context.bowls.map((bowl) => ({
    id: bowl.id,
    name: bowl.name,
    kind: bowl.kind || "movies",
    home: bowl.id === context.defaultBowlId,
    slips: Number(bowl.remaining_count) || 0,
    members: Number(bowl.member_count) || 0,
  }));
  if (bowls.length === 0) return answer("You don't have any bowls yet.", { bowls });
  const lines = bowls.map((bowl) => `${bowl.name}${bowl.home ? " (home)" : ""}: ${bowl.slips} in the bowl`);
  return answer(lines.join("\n"), { bowls });
}

async function searchMovies(args) {
  const query = String(args.query || "").trim();
  if (!query) return refusal("Say which movie to look for.");
  const year = Number.isInteger(args.year) ? `&primary_release_year=${args.year}` : "";
  const data = await tmdbFetch(`/search/movie?query=${encodeURIComponent(query)}&page=1&language=en-US&region=US&include_adult=false${year}`);
  const movies = (data?.results || []).slice(0, SEARCH_RESULT_LIMIT).map((movie) => ({
    tmdb_id: movie.id,
    title: movie.title,
    year: yearOf(movie.release_date),
    overview: String(movie.overview || "").slice(0, 200),
  }));
  if (movies.length === 0) return answer(`TMDB has no movie called "${query}".`, { movies });
  const lines = movies.map((movie) => `${movie.tmdb_id}: ${movie.title}${movie.year ? ` (${movie.year})` : ""}`);
  return answer(lines.join("\n"), { movies });
}

async function profileNames(client, bowlId) {
  const { data } = await client.rpc("get_bowl_profile_directory", { p_bowl_id: bowlId });
  return new Map((data || []).map((row) => [row.user_id, row.display_name || null]));
}

function addedBy(slip, names, userId) {
  if (isStarterPackMovie(slip)) return "the starter pack";
  if (slip.added_by && slip.added_by === userId) return "you";
  return getMovieAttributionLabel({ ...slip, profiles: { display_name: names.get(slip.added_by) || null } }) || "someone";
}

// My Movies, said aloud: the person's own slips and the starter pack's by
// name, and everyone else only as the counts the people sheet shows. What
// someone else put in is not told until it is drawn.
async function listBowl(args, { client, userId }) {
  const context = await loadContext(client);
  const { bowl, error: bowlError } = resolveBowl(context, args.bowl);
  if (!bowl) return refusal(bowlError);
  const [{ data, error }, names] = await Promise.all([
    client.from("bowl_movies").select(SLIP_FIELDS).eq("bowl_id", bowl.id).is("drawn_at", null)
      .order("added_at", { ascending: true }),
    profileNames(client, bowl.id),
  ]);
  if (error) throw error;
  const remaining = data || [];
  if (remaining.length === 0) return answer(`${bowl.name} is empty.`, { bowl: bowl.name, total: 0, slips: [], others: [] });

  const isListed = (slip) => isStarterPackMovie(slip) || Boolean(userId && slip.added_by === userId);
  const slips = remaining.filter(isListed).map((slip) => ({
    title: slip.title,
    year: yearOf(slip.release_date),
    added_by: addedBy(slip, names, userId),
    favorite: Boolean(slip.is_pinned),
  }));
  const counts = new Map();
  for (const slip of remaining) {
    if (isListed(slip)) continue;
    const key = getContributorBucketKey(slip);
    const entry = counts.get(key) || { name: addedBy(slip, names, userId), slips: 0 };
    entry.slips += 1;
    counts.set(key, entry);
  }
  const others = [...counts.values()];

  const lines = [
    `${bowl.name} holds ${remaining.length}.`,
    ...slips.map((slip) => `${slip.title}${slip.year ? ` (${slip.year})` : ""}, added by ${slip.added_by}`),
    ...(others.length > 0
      ? [`Hidden until drawn: ${others.map((other) => `${other.slips} from ${other.name}`).join(", ")}.`]
      : []),
  ];
  return answer(lines.join("\n"), { bowl: bowl.name, total: remaining.length, slips, others });
}

// The filters read each title's rating and services from a daily cache; the
// app fills a new title's entry right after adding it, and so does this, so
// the movie can be filtered on the next draw rather than the next morning.
async function warm(tmdbId, bowlId, accessToken) {
  const res = { status() { return this; }, json() { return this; } };
  try {
    await warmFilterMetadata({ method: "POST", body: { id: tmdbId, bowlId }, headers: { authorization: `Bearer ${accessToken}` } }, res);
  } catch (error) {
    console.error("[api/mcp] Failed to warm filter metadata", error?.message || error);
  }
}

async function addToBowl(args, { client, userId, accessToken }) {
  const tmdbId = Number.isInteger(args.tmdb_id) && args.tmdb_id > 0 ? args.tmdb_id : null;
  const noteError = getMovieNoteValidationError(args.note);
  if (noteError) return refusal(noteError);
  const note = normalizeMovieNote(args.note);

  const context = await loadContext(client);
  const { bowl, error: bowlError } = resolveBowl(context, args.bowl);
  if (!bowl) return refusal(bowlError);
  const slipBowl = isSlipKind(bowl.kind);

  let slip;
  if (slipBowl) {
    const title = String(args.title || "").trim();
    if (!title || tmdbId) return refusal(`${bowl.name} holds slips, not movies. Pass the slip's text as title.`);
    if (title.length > MAX_SLIP_NAME_LENGTH) return refusal(`Keep it under ${MAX_SLIP_NAME_LENGTH} characters.`);
    slip = { title, tmdb_id: null, cuisine: normalizeTag(args.tag), link: normalizeSlipLink(args.link) };
  } else if (tmdbId) {
    const details = await tmdbFetch(`/movie/${tmdbId}?language=en-US`);
    slip = {
      title: String(details?.title || "").trim(), tmdb_id: tmdbId,
      poster_path: details?.poster_path ?? null, release_date: details?.release_date || null,
      runtime: details?.runtime ?? null,
      genres: (details?.genres || []).map((genre) => genre?.name).filter(Boolean),
      overview: details?.overview ?? null,
    };
    if (!slip.title) return refusal("TMDB has no movie with that id.");
  } else {
    const title = String(args.title || "").trim();
    if (!title) return refusal("Find the movie with search_movies and pass its tmdb_id.");
    if (title.length > MAX_SLIP_NAME_LENGTH) return refusal(`Keep it under ${MAX_SLIP_NAME_LENGTH} characters.`);
    slip = { title, tmdb_id: null };
  }
  const label = slip.tmdb_id ? withYear(slip.title, slip.release_date) : slip.title;

  const { data: remaining, error: readError } = await client.from("bowl_movies").select(SLIP_FIELDS)
    .eq("bowl_id", bowl.id).is("drawn_at", null);
  if (readError) throw readError;
  const existing = slip.tmdb_id && (remaining || []).find((row) => Number(row.tmdb_id) === slip.tmdb_id);
  // A title with no TMDB id has nothing the database can call a duplicate,
  // so an assistant retrying after a lost answer would add it twice. The
  // same words from the same person, still undrawn, are taken as that retry.
  const sameWords = (title) => String(title || "").trim().toLowerCase() === slip.title.toLowerCase();
  if (!slip.tmdb_id && (remaining || []).some((row) => row.added_by === userId && sameWords(row.title))) {
    return answer(`${label} is already in ${bowl.name}, and it's yours.`, { bowl: bowl.name, added: false, reason: "already_yours" });
  }

  if (existing && isStarterPackMovie(existing)) {
    // Adding a pack title claims that slip, as it does in the app.
    const { data, error } = await client.rpc("claim_bowl_starter_pack_movie", {
      p_bowl_id: bowl.id, p_tmdb_id: slip.tmdb_id, p_note: note,
    });
    if (error) {
      if (error.code === "42501") return refusal(`You can't add to ${bowl.name}.`);
      return refusal(`${label} was just drawn or claimed by someone else. Try again.`);
    }
    const row = Array.isArray(data) ? data[0] : data;
    return answer(`Added ${label} to ${bowl.name}. It was in the starter pack; now it's yours.`,
      { bowl: bowl.name, added: true, id: row?.id || existing.id, title: slip.title });
  }
  if (existing) {
    if (existing.added_by === userId) {
      return answer(`${label} is already in ${bowl.name}, and it's yours.`, { bowl: bowl.name, added: false, reason: "already_yours" });
    }
    const names = await profileNames(client, bowl.id);
    return answer(`${label} is already in ${bowl.name}; ${addedBy(existing, names, userId)} added it.`,
      { bowl: bowl.name, added: false, reason: "duplicate" });
  }
  if ((remaining || []).length >= MAX_UNDRAWN_MOVIES_PER_BOWL) {
    return refusal(`${bowl.name} is full (${MAX_UNDRAWN_MOVIES_PER_BOWL} undrawn).`);
  }

  const now = new Date().toISOString();
  const payload = {
    id: randomUUID(), bowl_id: bowl.id, added_by: userId, tmdb_id: slip.tmdb_id, title: slip.title,
    poster_path: slip.poster_path ?? null, release_date: slip.release_date ?? null,
    runtime: slip.runtime ?? null, genres: slip.genres || [], overview: slip.overview ?? null,
    note, is_pinned: false, snapshot_at: now,
    ...(slip.cuisine ? { cuisine: slip.cuisine } : {}),
    ...(slip.link ? { link: slip.link } : {}),
  };
  const insert = (row) => client.from("bowl_movies").insert([row]).select("id").single();
  let response = await insert(payload);
  // Deployments that still require a TMDB id take a negative synthetic one
  // for a custom title, as the app does.
  if (response.error?.code === "23502" && /tmdb_id/i.test(`${response.error.message} ${response.error.details}`) && slip.tmdb_id === null) {
    response = await insert({ ...payload, tmdb_id: -Math.floor(Math.random() * 2_000_000_000) - 1 });
  }
  if (response.error) {
    const { code } = response.error;
    if (code === "23505") return answer(`${label} is already in ${bowl.name}.`, { bowl: bowl.name, added: false, reason: "duplicate" });
    if (code === "42501" || code === "23503") return refusal(`You can't add to ${bowl.name}.`);
    throw response.error;
  }
  if (slip.tmdb_id) await warm(slip.tmdb_id, bowl.id, accessToken);
  return answer(`Added ${label} to ${bowl.name}.`, { bowl: bowl.name, added: true, id: payload.id, title: slip.title });
}

const HANDLERS = {
  list_bowls: (args, context) => listBowls(context),
  search_movies: (args) => searchMovies(args),
  add_to_bowl: addToBowl,
  draw_from_bowl: (args, context) => drawFromBowl(args, context, { resolveBowl, loadContext, profileNames }),
  list_bowl: listBowl,
};

// A failure the person can act on comes back as a tool error the assistant
// reads; anything else is logged and answered generically.
export async function callMcpTool(name, args, context) {
  try {
    return await HANDLERS[name](args && typeof args === "object" ? args : {}, context);
  } catch (error) {
    console.error(`[api/mcp] ${name} failed`, error?.code || error?.statusCode || error?.message || error);
    return refusal("Movie Bowl couldn't do that just now. Try again in a moment.");
  }
}
