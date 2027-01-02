import { MAX_MOVIE_NOTE_LENGTH, normalizeMovieNote } from "./movieNote";

// Shorter than a slip's own note, so the sender's name always fits in front of
// it once it is someone else's slip. The database holds the same limit.
export const MAX_RECOMMENDATION_NOTE_LENGTH = 300;

// What the slip says once the movie is in the other person's bowl: the words
// with the name of whoever said them, because by the night it is drawn the
// slip is theirs and nothing else remembers who sent it.
export function buildRecommendedNote({ note, fromName } = {}) {
  const words = normalizeMovieNote(note);
  const name = normalizeMovieNote(fromName);
  if (!words) return name ? `Recommended by ${name}`.slice(0, MAX_MOVIE_NOTE_LENGTH) : null;
  return (name ? `${name}: ${words}` : words).slice(0, MAX_MOVIE_NOTE_LENGTH);
}
