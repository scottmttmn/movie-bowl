import { supabase } from "./supabase";
import { fetchProviderLinks } from "./providerLinks";
import { warmTmdbMovieFilterMetadata } from "./tmdbApi";
import { notifyBowlChange } from "./bowlChanges";
import { MAX_UNDRAWN_MOVIES_PER_BOWL } from "../utils/appLimits";
import { getMovieNoteValidationError, normalizeMovieNote } from "../utils/movieNote";
import { getMovieAttributionLabel } from "../utils/drawBuckets";
import { OFFLINE_MESSAGE, describeNetworkError, isOffline } from "../utils/networkErrors";
import { normalizeSlipLink, normalizeTag } from "../utils/slips";
import { BOWL_MOVIE_FIELDS } from "./bowlMovieFields";

export { BOWL_MOVIE_FIELDS };
export const addResult = (ok, code = null, message = null) => ({ ok, code, message });
export function getPositiveTmdbId(movie) {
  const id = Number(movie?.tmdb_id ?? movie?.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}
// Identifies the logical submission behind an operation: the same title going
// to the same bowl for the same person, whatever id a given attempt carries.
export function getSubmissionKey({ accountId, bowlId, movie }) {
  const tmdbId = getPositiveTmdbId(movie);
  return `${accountId}:${bowlId}:${tmdbId || String(movie?.title || "").trim().toLowerCase()}`;
}
// Codes whose write may still be in flight. Neither is a settled answer, so the
// operation stays claimed until it resolves and the same title cannot be sent
// again under a fresh id in the meantime.
export const UNSETTLED_ADD_CODES = ["outcome_unknown", "add_not_committed"];
export function isUnsettledAddCode(code) {
  return UNSETTLED_ADD_CODES.includes(code);
}
export function isDuplicateMovieError(error) {
  return error?.code === "23505" && /already in the bowl|bowl_active_tmdb_movies/i.test(`${error.message} ${error.details}`);
}
export function getDuplicateMovieMessage(movie, existingMovie) {
  const contributor = getMovieAttributionLabel(existingMovie);
  return movie?.title && contributor
    ? `"${movie.title.trim()}" is already in the bowl — ${contributor} added it, so it can come up on their turn.`
    : "This movie is already in the bowl.";
}

// A row read back comes without its joined profile, and an ordinary add's
// pending row is what normally supplies one.
const OWN_PROFILE = { display_name: "You" };
// Long enough for a refresh already running elsewhere to finish writing one
// title, which is TMDB plus a provider read.
const METADATA_SETTLE_MS = 15000;

export function createBowlMovieService({ client = supabase, offline = isOffline,
  publish = notifyBowlChange, warmProviders = fetchProviderLinks,
  warmMetadata = warmTmdbMovieFilterMetadata } = {}) {
  const inFlight = new Set();

  const unknown = (operation) => addResult(false, "outcome_unknown",
    `Could not confirm whether ${operation.movie.title} was added to ${operation.bowlName || "this bowl"}. Check its status before trying again.`);

  const notCommitted = (operation) => addResult(false, "add_not_committed",
    `${operation.movie.title} has not been added to ${operation.bowlName || "this bowl"}. Try again — the same submission cannot add it twice.`);

  const matchesSubmission = (row, operation) => row.added_by === operation.accountId
    && row.bowl_id === operation.bowlId
    && row.title === String(operation.movie.title).trim()
    && getPositiveTmdbId(row) === getPositiveTmdbId(operation.movie)
    && normalizeMovieNote(row.note) === normalizeMovieNote(operation.movie.note);

  async function checkStatus(operation) {
    try {
      const { data: auth, error: authError } = await client.auth.getSession();
      if (authError || auth?.session?.user?.id !== operation.accountId || operation.isCurrent?.() === false) {
        return addResult(false, "not_authenticated", "You must be signed in to add a movie.");
      }
      const { data, error } = await client.from("bowl_movies").select(BOWL_MOVIE_FIELDS)
        .eq("id", operation.submissionId).maybeSingle();
      if (error) return unknown(operation);
      // The id read back is the submission's own primary key, so a row that is
      // not ours means retrying could only collide with it. Stay uncertain.
      if (data) return matchesSubmission(data, operation) ? { ...addResult(true), movie: data } : unknown(operation);
      // Nothing holds the id. Resending the same submission is safe even if the
      // first write is still in flight: whichever arrives second loses the
      // primary key and reconciles here rather than adding a second slip.
      return notCommitted(operation);
    } catch {
      // A failed read cannot establish whether the write committed.
      return unknown(operation);
    }
  }

  // Already this person's, so there is nothing to add. The row is published so
  // an open dashboard that has not seen it yet catches up.
  function alreadyOwn({ accountId, bowlId }, movie, row) {
    publish({ type: "add", phase: "success", userId: accountId, bowlId, submissionId: row.id,
      movie: { ...row, profiles: OWN_PROFILE, local_status: null, local_temp_id: null } });
    return addResult(false, "duplicate_movie", `"${movie.title}" is already in the bowl, and it's yours.`);
  }

  async function add(operation) {
    const { bowlId, accountId, submissionId } = operation;
    const movie = { ...operation.movie, title: String(operation.movie?.title || "").trim() };
    if (!bowlId || !movie?.title?.trim() || !submissionId) return addResult(false, "invalid_movie", "Choose a movie to add.");
    const noteError = getMovieNoteValidationError(movie.note);
    if (noteError) return addResult(false, "comment_too_long", noteError);
    if (offline()) return addResult(false, "offline", OFFLINE_MESSAGE);
    const tmdbId = getPositiveTmdbId(movie);
    const key = getSubmissionKey({ accountId, bowlId, movie });
    if (inFlight.has(key)) return addResult(false, "duplicate_movie", getDuplicateMovieMessage(movie));
    inFlight.add(key);
    let optimistic = false;
    let dispatched = false;
    let existingMovie;
    let result;
    let user;
    let accessToken;
    const current = () => operation.isCurrent?.() !== false;
    const warm = (settled) => {
      if (settled?.ok && tmdbId && accessToken && current()) {
        Promise.resolve().then(() => warmProviders(tmdbId, bowlId)).catch(() => {});
        // The cache row lands only when this returns, after the add's success
        // event has gone out, so anything that read on that event reads again.
        // "current" can also mean another refresh holds the title right now
        // and has yet to write it, so that answer gets one later look too.
        const announce = () => publish({ type: "metadata", bowlId, tmdbId });
        Promise.resolve().then(() => warmMetadata(tmdbId, bowlId, accessToken))
          .then((response) => {
            announce();
            if (response?.status === "current") setTimeout(announce, METADATA_SETTLE_MS);
          }).catch(() => {});
      }
      return settled;
    };
    try {
      const { data: auth, error: authError } = await client.auth.getSession();
      user = auth?.session?.user;
      accessToken = auth?.session?.access_token;
      if (authError || !user || user.id !== accountId || !current()) {
        return addResult(false, "not_authenticated", "You must be signed in to add a movie.");
      }
      // The access check and the bowl read are both reads, so they go out
      // together; access is still decided before anything uses the rows, and
      // row-level security already limits what the read can return.
      const [
        { data: context, error: accessError },
        { data: remaining, error: readError },
      ] = await Promise.all([
        client.rpc("get_my_bowl_context"),
        client.from("bowl_movies")
          .select(BOWL_MOVIE_FIELDS).eq("bowl_id", bowlId).is("drawn_at", null).order("added_at", { ascending: true }),
      ]);
      if (accessError) throw accessError;
      if (!context?.bowls?.some((bowl) => bowl.id === bowlId)) {
        return addResult(false, "access_lost", "You no longer have access to this bowl. Choose another bowl.");
      }
      if (readError) throw readError;
      // Ahead of both the limit and the duplicate check: this submission already
      // succeeded, so neither is its problem. Its own late-landed row could be
      // the one filling the bowl, or the one that looks like a duplicate.
      const landed = (remaining || []).find((row) => row.id === submissionId);
      if (landed && matchesSubmission(landed, operation)) {
        result = { ...addResult(true), movie: { ...landed, local_status: null, local_temp_id: null } };
        publish({ type: "add", phase: "success", userId: accountId, bowlId, submissionId, movie: result.movie });
        return warm(result);
      }
      existingMovie = tmdbId && (remaining || []).find((row) => getPositiveTmdbId(row) === tmdbId);
      if (existingMovie && existingMovie.added_by === accountId) {
        return alreadyOwn(operation, movie, existingMovie);
      }
      if ((remaining || []).length >= MAX_UNDRAWN_MOVIES_PER_BOWL) {
        return addResult(false, "limit_reached", `Bowl is at the undrawn movie limit (${MAX_UNDRAWN_MOVIES_PER_BOWL}).`);
      }
      if (existingMovie) {
        const { data: profiles } = await client.rpc("get_bowl_profile_directory", { p_bowl_id: bowlId });
        const profile = profiles?.find((row) => row.user_id === existingMovie.added_by);
        if (profile) {
          existingMovie = {
            ...existingMovie,
            profiles: { display_name: profile.display_name || null },
          };
        }
        return addResult(false, "duplicate_movie", getDuplicateMovieMessage(movie, existingMovie));
      }
      const { data: latestAuth, error: latestAuthError } = await client.auth.getSession();
      if (latestAuthError || latestAuth?.session?.user?.id !== accountId || !current()) {
        return addResult(false, "not_authenticated", "You must be signed in to add a movie.");
      }
      const now = new Date().toISOString();
      const payload = {
        id: submissionId, bowl_id: bowlId, added_by: accountId, tmdb_id: tmdbId,
        title: movie.title.trim(), poster_path: movie.poster_path ?? null,
        release_date: movie.release_date ?? null, runtime: movie.runtime ?? null,
        genres: (Array.isArray(movie.genres) ? movie.genres : []).map((genre) => typeof genre === "string" ? genre : genre?.name).filter(Boolean),
        overview: movie.overview ?? null, note: normalizeMovieNote(movie.note),
        is_pinned: false, snapshot_at: now,
        // Only an anything slip carries these, and a movie bowl refuses them,
        // so a movie's insert never names the columns at all.
        ...(normalizeTag(movie.cuisine) ? { cuisine: normalizeTag(movie.cuisine) } : {}),
        ...(normalizeSlipLink(movie.link) ? { link: normalizeSlipLink(movie.link) } : {}),
      };
      optimistic = true;
      publish({ type: "add", phase: "pending", userId: accountId, bowlId, submissionId,
        movie: { ...payload, local_temp_id: submissionId, local_status: "syncing", added_at: now,
          drawn_at: null, drawn_by: null, profiles: { display_name: "You" } } });
      const insert = (row) => client.from("bowl_movies").insert([row]).select(BOWL_MOVIE_FIELDS).single();
      dispatched = true;
      let response = await insert(payload);
      if (response.error?.code === "23502" && /tmdb_id/i.test(`${response.error.message} ${response.error.details}`) && tmdbId === null && current()) {
        response = await insert({ ...payload, tmdb_id: -Math.floor(Math.random() * 2_000_000_000) - 1 });
      }
      if (response.error) throw response.error;
      const persisted = Array.isArray(response.data) ? response.data[0] : response.data;
      result = persisted?.id ? { ...addResult(true), movie: { ...persisted, local_status: null, local_temp_id: null } } : await checkStatus(operation);
    } catch (error) {
      if (isDuplicateMovieError(error)) {
        result = addResult(false, "duplicate_movie", getDuplicateMovieMessage(movie, existingMovie));
      } else if (error?.code === "42501" || error?.code === "23503") {
        result = addResult(false, "access_lost", "You no longer have access to this bowl. Choose another bowl.");
      } else if (dispatched && (!/^(?:[0-9A-Z]{5}|PGRST[0-9]+)$/.test(error?.code || "") || (error.code === "23505" && /pkey/i.test(error.message || "")))) {
        result = await checkStatus(operation);
      } else {
        result = addResult(false, "add_failed", describeNetworkError(error, "Could not add this movie. Please try again."));
      }
    } finally {
      inFlight.delete(key);
      if (optimistic && current()) publish({ type: "add", phase: result?.ok ? "success" : "error",
        userId: accountId, bowlId, submissionId, movie: result?.movie });
    }
    return warm(result);
  }
  return { add, checkStatus };
}

export const bowlMovieService = createBowlMovieService();
