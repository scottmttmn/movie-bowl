import { supabase } from "./supabase";
import { normalizeMovieNote } from "../utils/movieNote";
import { describeNetworkError } from "../utils/networkErrors";

const CREATE_ERROR = "Could not make the link. Please try again.";

export function getRecommendationUrl(token, origin = window.location.origin) {
  return `${origin}/r/${encodeURIComponent(token)}`;
}

/**
 * Makes a link recommending one movie. The same note about the same movie
 * answers the same link, so a retry never makes a second.
 */
export async function createRecommendation({ tmdbId, note }) {
  try {
    const { data, error } = await supabase.rpc("create_movie_recommendation", {
      p_tmdb_id: Number(tmdbId),
      p_note: normalizeMovieNote(note),
    });
    if (error || !data) {
      console.error("[recommendations] Failed to make a link", error);
      // P0001 is the database speaking to the person: the daily limit.
      return { ok: false, message: error?.code === "P0001" ? error.message : describeNetworkError(error, CREATE_ERROR) };
    }
    return { ok: true, url: getRecommendationUrl(String(data)) };
  } catch (error) {
    console.error("[recommendations] Unexpected error making a link", error);
    return { ok: false, message: describeNetworkError(error, CREATE_ERROR) };
  }
}

/** What a link holds. `status` is "ready", "off" (no such link) or "error". */
export async function fetchRecommendation(token) {
  if (!token) return { status: "off" };
  try {
    const { data, error } = await supabase.rpc("get_movie_recommendation", { p_token: token });
    if (error) {
      console.error("[recommendations] Failed to load a recommendation", error);
      return { status: "error" };
    }
    if (!data?.tmdb_id) return { status: "off" };
    return {
      status: "ready",
      tmdbId: Number(data.tmdb_id),
      note: normalizeMovieNote(data.note),
      fromName: normalizeMovieNote(data.from_name) || "",
    };
  } catch (error) {
    console.error("[recommendations] Unexpected error loading a recommendation", error);
    return { status: "error" };
  }
}
