import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { readAllRows } from "../lib/readAllRows";
import { bowlMovieActions } from "../lib/bowlMovieActions";
import { markMovieWatched, undoMovieWatched } from "../lib/markWatched";
import { bowlMovieService, addResult, getPositiveTmdbId, isDuplicateMovieError, getDuplicateMovieMessage } from "../lib/addBowlMovie";
import { subscribeBowlChanges, notifyBowlChange } from "../lib/bowlChanges";
import { MAX_UNDRAWN_MOVIES_PER_BOWL } from "../utils/appLimits";
import { getDrawSelection, getResolvedDrawPool } from "../utils/drawSelection";
import { filterPresentMovies } from "../utils/whoIsHere";
import { awayUserIds, SKIP_SEEN_FAILED, SKIP_SEEN_LABEL } from "../utils/skipSeen";
import { filterActiveMixMovies } from "../utils/bowlMix";
import { getDrawReveal } from "../utils/drawReveal";
import { DEFAULT_DRAW_METHOD, getDrawMethod } from "../utils/drawMethods";
import { isStarterPackMovie } from "../utils/drawBuckets";
import {
  getMovieFromDrawCandidate,
  hydrateDrawCandidate,
} from "../utils/selectDrawCandidate";
import {
  OFFLINE_MESSAGE,
  describeNetworkError,
  isOffline,
  isOfflineError,
} from "../utils/networkErrors";
import { getBrowserTimeZone } from "../utils/getBrowserTimeZone";
import useBowlFilterMetadata from "./useBowlFilterMetadata";

function sortByAddedAtAscending(movies = []) {
  return [...movies].sort((a, b) => {
    const aTime = new Date(a?.added_at || 0).getTime();
    const bTime = new Date(b?.added_at || 0).getTime();
    return aTime - bTime;
  });
}

function getDrawFailureMessage(error) {
  // Check this first: none of the codes below can be trusted when the request
  // never reached the database.
  if (isOfflineError(error)) return OFFLINE_MESSAGE;

  const errorCode = String(error?.code || "");
  const errorMessageText = String(error?.message || "").toLowerCase();

  if (errorCode === "42501" || errorMessageText.includes("permission denied")) {
    return "You don't have permission to draw in this bowl.";
  }
  if (
    errorCode === "PGRST202" ||
    (errorMessageText.includes("draw_bowl_movie_by_rotation") &&
      (errorMessageText.includes("could not find") || errorMessageText.includes("does not exist")))
  ) {
    return "Rotation requires the latest database migration. Please run it and try again.";
  }
  if (errorMessageText.includes("now uses rotation")) {
    return "This bowl now uses rotation. Refresh Movie Bowl and try again.";
  }
  if (errorMessageText.includes("stale")) {
    return "The eligible movie pool changed. Please try again.";
  }
  if (errorMessageText.includes("no longer available")) {
    return "That movie is no longer available to draw.";
  }
  return "Could not draw a movie. Please try again.";
}

function getPinUpdateFailureMessage(error) {
  if (isOfflineError(error)) return OFFLINE_MESSAGE;

  const errorCode = String(error?.code || "");
  const errorMessageText = String(error?.message || "").toLowerCase();

  if (
    errorCode === "PGRST202" ||
    (errorMessageText.includes("set_own_bowl_movie_pin") &&
      (errorMessageText.includes("could not find") || errorMessageText.includes("does not exist")))
  ) {
    return "Favorites require the latest database migration. Please run it and try again.";
  }
  if (errorCode === "42501" || errorMessageText.includes("permission denied")) {
    return "You don't have permission to favorite this movie.";
  }
  if (errorMessageText.includes("no longer available")) {
    return "This movie is no longer available to favorite.";
  }
  return "Could not favorite this movie. Please try again.";
}

function createProfileByUserId(profileRows = []) {
  return new Map(
    profileRows
      .filter((profile) => profile?.user_id)
      .map((profile) => [profile.user_id, { display_name: profile.display_name || null }])
  );
}

function attachContributorProfile(row, profileByUserId) {
  const profile = profileByUserId.get(row?.added_by);
  return profile
    ? {
      ...row,
      profiles: profile,
    }
    : row;
}

// useBowl is the core state engine for a bowl.
// It manages bowl state and defines how that state transitions (add + draw).

export default function useBowl(bowlId, { drawMethod = DEFAULT_DRAW_METHOD } = {}) {
  // Primary bowl state:
  // - remaining: movies not yet drawn (drawn_at is null)
  // - watched: bowl draw events that have not been returned to the bowl
  const [bowl, setBowl] = useState({ remaining: [], watched: [] });
  const filterMetadataFetchers = useBowlFilterMetadata(bowlId, bowl.remaining);

  // Simple loading/error flags for DB-backed state.
  const [isLoading, setIsLoading] = useState(true);
  // Which bowl the rows in `bowl` were read for. A route change keeps the last
  // bowl's rows and its settled isLoading for a render or more before the new
  // read starts, so "not loading" alone cannot say the rows are this bowl's.
  const [loadedBowlId, setLoadedBowlId] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const loadedUserId = useRef(null);
  const loadSequence = useRef(0);
  const movieRevision = useRef(0);
  const recentMovieChanges = useRef(new Map());
  // Set when a load fails for connectivity reasons, so reconnecting can retry it.
  const failedWhileOfflineRef = useRef(false);

  const loadBowlMovies = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const revisionAtStart = movieRevision.current;
    if (!bowlId) {
      setBowl({ remaining: [], watched: [] });
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    failedWhileOfflineRef.current = false;

    try {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      const user = authData?.session?.user;
      if (sequence !== loadSequence.current) return;

      if (authError || !user) {
        setBowl({ remaining: [], watched: [] });
        return;
      }

      loadedUserId.current = user.id;

      // The three reads are independent, so they go out together: one round
      // trip rather than three before the bowl can render. Their results are
      // still handled in the original order, so the error that wins is the same.
      const remainingRequest = supabase
        .from("bowl_movies")
        .select(
          "id, bowl_id, tmdb_id, title, poster_path, release_date, runtime, genres, overview, note, is_pinned, added_by, added_by_name, starter_pack, claimed_from_starter_pack, claimed_from_starter_pack_name, added_at, drawn_at, drawn_by, snapshot_at, cuisine, link, mix_guest_id"
        )
        .eq("bowl_id", bowlId)
        .is("drawn_at", null)
        .order("added_at", { ascending: true });

      // Draw events are separate from current bowl slips so a return to the
      // bowl never erases the fact that the bowl made a draw. A draw the owner
      // removed from the watched history is kept for the same reason, and is
      // filtered out here just like a returned one.
      // Paged, because a long-running bowl outgrows a single read.
      const drawEventsRequest = readAllRows(() =>
        supabase
          .from("bowl_draw_events")
          .select(
            "id, bowl_id, source_bowl_movie_id, tmdb_id, title, poster_path, release_date, runtime, genres, overview, note, added_by, added_by_name, starter_pack, drawn_at, drawn_by, snapshot_at, returned_at, returned_by, cuisine, link, mix_parent_event_id"
          )
          .eq("bowl_id", bowlId)
          .is("returned_at", null)
          .is("removed_at", null)
          .order("drawn_at", { ascending: false })
          .order("id", { ascending: true })
      );

      const profilesRequest = supabase.rpc(
        "get_bowl_profile_directory",
        { p_bowl_id: bowlId }
      );

      const [
        { data: remaining, error: remainingError },
        { data: drawEvents, error: watchedError },
        { data: profileRows, error: profilesError },
      ] = await Promise.all([remainingRequest, drawEventsRequest, profilesRequest]);

      if (remainingError) {
        console.error("[useBowl] Failed to load remaining movies", remainingError);
        failedWhileOfflineRef.current ||= isOfflineError(remainingError);
        setErrorMessage(
          describeNetworkError(remainingError, "Failed to load remaining movies.")
        );
      }

      if (watchedError) {
        console.error("[useBowl] Failed to load watched movies", watchedError);
        failedWhileOfflineRef.current ||= isOfflineError(watchedError);
        setErrorMessage(
          describeNetworkError(watchedError, "Failed to load watched movies.")
        );
      }

      if (profilesError) {
        console.error("[useBowl] Failed to load contributor profiles", profilesError);
      }

      const profileByUserId = createProfileByUserId(profileRows || []);
      if (sequence !== loadSequence.current) return;
      // A read begun before a mutation committed may contain an older snapshot.
      // Preserve confirmed adds, edits, and removals until a subsequent fresh read.
      const changesDuringRead = [];
      for (const [id, addition] of recentMovieChanges.current) {
        if (addition.bowlId === bowlId && addition.revision > revisionAtStart) {
          changesDuringRead.push({ id, movie: addition.movie });
        } else {
          recentMovieChanges.current.delete(id);
        }
      }

      const mappedDrawEvents = (drawEvents || []).map((event) => {
        const eventWithProfile = attachContributorProfile(
          event,
          profileByUserId
        );
        return {
          ...eventWithProfile,
          drawEventId: event.id,
          bowlMovieId: event.source_bowl_movie_id,
        };
      });

      setBowl((prev) => {
        const pendingRemaining = (prev.remaining || []).filter(
          (movie) => movie?.local_status === "syncing"
        );
        let nextRemaining = (remaining || []).map((movie) =>
          attachContributorProfile(movie, profileByUserId)
        );
        for (const { id, movie } of changesDuringRead) {
          nextRemaining = nextRemaining.filter((row) => row.id !== id);
          if (movie && !movie.drawn_at) {
            nextRemaining.push(attachContributorProfile(movie, profileByUserId));
          }
        }

        const mergedPending = pendingRemaining.filter((pendingMovie) => {
          const pendingSnapshot = String(pendingMovie?.snapshot_at || "");
          const pendingAddedBy = String(pendingMovie?.added_by || "");
          return !nextRemaining.some((row) => {
            const rowSnapshot = String(row?.snapshot_at || "");
            const rowAddedBy = String(row?.added_by || "");
            return row.id === pendingMovie.id || (rowSnapshot && rowSnapshot === pendingSnapshot && rowAddedBy === pendingAddedBy);
          });
        });

        return {
          remaining: sortByAddedAtAscending([...nextRemaining, ...mergedPending]),
          watched: mappedDrawEvents,
        };
      });
      // The watched list this read settled on, for a caller that must act on
      // it before the next render -- a draw announced from another screen is
      // only played once this shows it happened.
      return watchedError ? null : { watched: mappedDrawEvents };
    } catch (err) {
      if (sequence !== loadSequence.current) return;
      console.error("[useBowl] Unexpected error loading bowl movies", err);
      failedWhileOfflineRef.current = isOfflineError(err);
      setErrorMessage(
        describeNetworkError(err, "Unexpected error loading bowl movies.")
      );
      setBowl({ remaining: [], watched: [] });
    } finally {
      if (sequence === loadSequence.current) {
        setIsLoading(false);
        setLoadedBowlId(bowlId);
      }
    }
  }, [bowlId]);

  useEffect(() => {
    // Load DB-backed bowl movies whenever the bowl changes.
    loadBowlMovies();
    return () => { loadSequence.current += 1; };
  }, [loadBowlMovies]);

  useEffect(() => {
    // A bowl that failed to load while offline would otherwise sit empty until
    // the user thought to refresh. Retry on reconnect, but only when the last
    // attempt actually failed, so a flapping connection cannot spam the API.
    const handleOnline = () => {
      if (!failedWhileOfflineRef.current) return;
      failedWhileOfflineRef.current = false;
      loadBowlMovies();
    };

    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [loadBowlMovies]);

  // Resolve the eligible pool, record the bowl draw and personal history
  // entries atomically, then reload the remaining/watched lists.
  const handleDraw = useCallback(async (options = {}) => {
    if (!bowlId) return null;
    // Right after a bowl switch the rows are still the last bowl's. Drawing
    // them would send that bowl's titles under this bowl's id.
    if (loadedBowlId !== bowlId) return null;
    // `awayKeys` are the members not in the room tonight: their slips sit
    // this draw out, before any filter runs.
    // `mixGuestIds` are tonight's friends: copies of anyone who has gone home
    // are left out, which the server would refuse anyway.
    const drawableRemaining = filterActiveMixMovies(
      filterPresentMovies(bowl.remaining, options.awayKeys),
      options.mixGuestIds ?? null
    ).filter((movie) => movie?.local_status !== "syncing");
    if (drawableRemaining.length === 0) return null;

    // A draw is server-authoritative, so a confirmed-offline device cannot
    // complete one. Say so up front rather than after a spinner and a timeout.
    if (isOffline()) {
      setErrorMessage(OFFLINE_MESSAGE);
      return null;
    }

    setErrorMessage(null);

    // With a friend here, what someone in the room has seen this past year
    // sits out (`useSkipSeen`). Asked again now rather than taken from the
    // screen, and a draw that cannot check says so instead of not skipping.
    let seenFilter = null;
    if (options.fetchSkippedIds) {
      try {
        seenFilter = { skippedIds: await options.fetchSkippedIds(options.awayKeys) };
      } catch (error) {
        console.error("[useBowl] Failed to check what has been seen", error);
        setErrorMessage(`${SKIP_SEEN_FAILED} Try again, or turn off "${SKIP_SEEN_LABEL}".`);
        return null;
      }
    }

    const activeDrawMethod = options.drawMethod ?? drawMethod;
    const method = getDrawMethod(activeDrawMethod);
    const watchedTimeZone = getBrowserTimeZone();
    const fetchProviders = filterMetadataFetchers.fetchProviders;
    const selectionOptions = {
      remainingMovies: drawableRemaining,
      prioritizeByServices: options.prioritizeByServices,
      prioritizeByServiceRank: options.prioritizeByServiceRank,
      userStreamingServices: options.userStreamingServices,
      ratingFilter: options.ratingFilter,
      genreFilter: options.genreFilter,
      runtimeFilter: options.runtimeFilter,
      tagFilter: options.tagFilter,
      seenFilter,
      fetchProviders,
      fetchMovieDetails: filterMetadataFetchers.fetchMovieDetails,
      fetchFilterMetadata: filterMetadataFetchers.fetchFilterMetadata,
    };

    // The screen starts arranging the pool while the request is in flight, so
    // it hears about the pool before the draw is sent. It never hears who was
    // drawn until the draw is recorded.
    const announcePool = (pool) => {
      try {
        options.onPoolResolved?.(pool);
      } catch (error) {
        console.error("[useBowl] Draw pool listener failed", error);
      }
    };

    let selected;
    let drawPool = [];
    let rotationTurn = null;
    try {
      if (method.selectionMode === "server_rotation") {
        const { candidates, errorMessage: drawError } = await getResolvedDrawPool(
          selectionOptions
        );
        if (drawError) {
          setErrorMessage(drawError);
          return null;
        }

        const candidateMovieIds = candidates
          .map((candidate) => getMovieFromDrawCandidate(candidate)?.id)
          .filter(Boolean);
        if (candidateMovieIds.length === 0) return null;
        announcePool(candidates);

        const { data, error } = await supabase.rpc("draw_bowl_movie_by_rotation", {
          p_bowl_id: bowlId,
          p_candidate_movie_ids: candidateMovieIds,
          p_watched_timezone: watchedTimeZone,
        });
        if (error) {
          console.error("[useBowl] Failed to draw movie by rotation", error);
          setErrorMessage(getDrawFailureMessage(error));
          return null;
        }

        const rotationResult = Array.isArray(data) ? data[0] : data;
        const selectedMovieId = rotationResult?.bowl_movie_id;
        const selectedCandidate = candidates.find(
          (candidate) =>
            String(getMovieFromDrawCandidate(candidate)?.id || "") ===
            String(selectedMovieId || "")
        );
        if (!selectedCandidate) {
          console.error("[useBowl] Rotation returned a movie outside the resolved pool", {
            selectedMovieId,
          });
          setErrorMessage("The eligible movie pool changed. Please try again.");
          notifyBowlChange({ type: "context", bowlId });
          await loadBowlMovies();
          return null;
        }

        selected = await hydrateDrawCandidate(selectedCandidate, fetchProviders);
        drawPool = candidates;
        rotationTurn = {
          turnBucketKey: rotationResult?.turn_bucket_key || null,
          rotationQueue: rotationResult?.rotation_queue || null,
        };
      } else {
        const { selected: clientSelected, candidates, errorMessage: drawError } =
          await getDrawSelection({
            ...selectionOptions,
            randomFn: options.randomFn,
            drawMethod: activeDrawMethod,
          });
        if (drawError) {
          setErrorMessage(drawError);
          return null;
        }
        if (!clientSelected) return null;
        announcePool(candidates || []);

        // A pack slip names no one, so the turn it was drawn on is sent with it.
        // Every other draw keeps the two-argument call its contributor already
        // answers for.
        const turnBucketKey = isStarterPackMovie(clientSelected.movie)
          ? clientSelected.turnBucketKey
          : null;
        const { error } = await supabase.rpc("draw_bowl_movie", {
          p_bowl_movie_id: clientSelected.movie.id,
          p_watched_timezone: watchedTimeZone,
          ...(turnBucketKey ? { p_turn_bucket_key: turnBucketKey } : {}),
        });
        if (error) {
          console.error("[useBowl] Failed to draw movie", error);
          setErrorMessage(getDrawFailureMessage(error));
          return null;
        }
        selected = clientSelected;
        drawPool = candidates || [];
      }
    } catch (error) {
      console.error("[useBowl] Unexpected error drawing movie", error);
      setErrorMessage("Could not draw a movie. Please try again.");
      return null;
    }

    if (!selected) return null;
    const drawn = selected.movie;

    // Members marked away were not there to watch it: the draw gave them a
    // history row like everyone else, and this takes theirs back out. The draw
    // is already saved; if this fails they keep the entry, which they can
    // delete themselves, so the failure is logged and not shown. (A
    // slip draw writes no history, so there it finds nothing to take.)
    const awayIds = awayUserIds(options.awayKeys);
    if (awayIds.length > 0) {
      try {
        const { error } = await supabase.rpc("leave_away_members_out_of_draw", {
          p_bowl_movie_id: drawn.id,
          p_away_user_ids: awayIds,
        });
        if (error) console.error("[useBowl] Failed to leave away members out of the draw", error);
      } catch (error) {
        console.error("[useBowl] Failed to leave away members out of the draw", error);
      }
    }

    // Friends visiting tonight get the draw too, and their own bowl does when
    // two of its people were here (`settle_bowl_mix_draw`). Like the line
    // above, a failure leaves an ordinary draw, so it is logged, not shown.
    if (options.mixGuestIds?.length > 0 || drawn.mix_guest_id) {
      try {
        const { error } = await supabase.rpc("settle_bowl_mix_draw", {
          p_bowl_movie_id: drawn.id,
          p_away_user_ids: awayIds,
        });
        if (error) console.error("[useBowl] Failed to settle the friends' part of the draw", error);
      } catch (error) {
        console.error("[useBowl] Failed to settle the friends' part of the draw", error);
      }
    }

    // Reload after updating.
    notifyBowlChange({ type: "context", bowlId });
    await loadBowlMovies();

    return {
      ...drawn,
      streamingProviders: selected.providers || [],
      streamingProviderLogos: selected.providerLogos || {},
      streamingAvailability: selected.availability || {},
      streamingWatchUrl: selected.watchUrl || null,
      streamingProviderStatus: selected.providerStatus || "ready",
      streamingRegion: selected.region || "US",
      streamingFetchedAt: selected.fetchedAt || null,
      drawReveal: getDrawReveal({
        drawMethod: activeDrawMethod,
        pool: drawPool,
        drawn,
        turnBucketKey: rotationTurn?.turnBucketKey || selected.turnBucketKey || null,
        rotationQueue: rotationTurn?.rotationQueue || null,
      }),
    };
  }, [bowlId, loadedBowlId, bowl.remaining, loadBowlMovies, drawMethod, filterMetadataFetchers]);

  useEffect(() => subscribeBowlChanges((change) => {
    if (change.bowlId !== bowlId || change.userId !== loadedUserId.current) return;
    if (change.type === "movie") {
      const movie = change.action === "remove" ? null : change.movie;
      recentMovieChanges.current.set(change.movieId, { bowlId, movie, revision: ++movieRevision.current });
      setBowl((previous) => ({ ...previous, remaining: previous.remaining.flatMap((row) =>
        row.id !== change.movieId ? [row] : movie && !movie.drawn_at ? [{ ...row, ...movie }] : []) }));
      return;
    }
    if (change.type !== "add") return;
    if (change.phase === "success" && change.movie) {
      recentMovieChanges.current.set(change.movie.id, {
        bowlId, movie: change.movie, revision: ++movieRevision.current,
      });
    }
    setBowl((previous) => {
      const pending = previous.remaining.find((row) => row.id === change.submissionId);
      const remaining = previous.remaining.filter((row) => row.id !== change.submissionId);
      if (change.movie && change.phase !== "error" && !change.movie.drawn_at) {
        remaining.push({ ...pending, ...change.movie });
      }
      return { ...previous, remaining: sortByAddedAtAscending(remaining) };
    });
  }), [bowlId]);

  const handleAddMovie = useCallback(async (movie) => {
    let result;
    try {
      const { data } = await supabase.auth.getSession();
      result = await bowlMovieService.add({ movie, bowlId,
        accountId: data?.session?.user?.id, submissionId: crypto.randomUUID() });
    } catch (error) {
      result = addResult(false, "add_failed", describeNetworkError(error, "Could not add this movie. Please try again."));
    }
    setErrorMessage(result.ok ? null : result.message);
    return result;
  }, [bowlId]);

  const handleUpdateMovieNote = useCallback(async (movieId, note) => {
    const result = await bowlMovieActions.updateNote({
      accountId: loadedUserId.current, bowlId, movieId, note,
    });
    if (!result.ok) await loadBowlMovies();
    return result;
  }, [bowlId, loadBowlMovies]);

  const handleSetMoviePin = useCallback(
    async (movieId, pinned) => {
      if (!bowlId || !movieId) {
        return addResult(false, "invalid_movie", "Choose a movie to favorite.");
      }
      if (isOffline()) {
        return addResult(false, "offline", OFFLINE_MESSAGE);
      }

      const targetMovie = (bowl.remaining || []).find(
        (movie) => String(movie?.id || "") === String(movieId)
      );
      if (!targetMovie || targetMovie.local_status === "syncing") {
        return addResult(
          false,
          "pin_update_failed",
          "This movie is no longer available to favorite."
        );
      }

      const shouldPin = Boolean(pinned);
      const contributorId = targetMovie.added_by;
      setBowl((prev) => ({
        ...prev,
        remaining: (prev.remaining || []).map((movie) => {
          const isTarget = String(movie?.id || "") === String(movieId);
          if (!shouldPin) {
            return isTarget ? { ...movie, is_pinned: false } : movie;
          }
          if (movie?.added_by !== contributorId || movie.local_status === "syncing") {
            return movie;
          }
          return { ...movie, is_pinned: isTarget };
        }),
      }));

      try {
        const { data, error } = await supabase.rpc("set_own_bowl_movie_pin", {
          p_bowl_movie_id: movieId,
          p_pinned: shouldPin,
        });

        if (error) {
          console.error("[useBowl] Failed to update pinned movie", error);
          const message = getPinUpdateFailureMessage(error);
          notifyBowlChange({ type: "context", bowlId });
          await loadBowlMovies();
          return addResult(false, "pin_update_failed", message);
        }

        const updatedMovie = Array.isArray(data) ? data[0] : data;
        setBowl((prev) => ({
          ...prev,
          remaining: (prev.remaining || []).map((movie) =>
            String(movie?.id || "") === String(movieId)
              ? { ...movie, ...(updatedMovie || {}), is_pinned: shouldPin }
              : movie
          ),
        }));
        return {
          ...addResult(true),
          movie: updatedMovie || { id: movieId, is_pinned: shouldPin },
        };
      } catch (error) {
        console.error("[useBowl] Unexpected error updating pinned movie", error);
        notifyBowlChange({ type: "context", bowlId });
        await loadBowlMovies();
        return addResult(
          false,
          "pin_update_failed",
          getPinUpdateFailureMessage(error)
        );
      }
    },
    [bowlId, bowl.remaining, loadBowlMovies]
  );

  const handleDeleteMovie = useCallback(async (movieId) => {
    const result = await bowlMovieActions.remove({
      accountId: loadedUserId.current, bowlId, movieId,
    });
    await loadBowlMovies();
    if (!result.ok) setErrorMessage(result.message);
    return result.ok;
  }, [bowlId, loadBowlMovies]);

  // Your own movie, watched without a draw. Whatever the answer, the bowl is
  // read again: a movie that could not be marked has usually left already.
  const handleMarkWatched = useCallback(async (movieId, choices) => {
    const result = await markMovieWatched({ movieId, ...choices });
    if (result.ok) {
      notifyBowlChange({ type: "movie", action: "remove", userId: loadedUserId.current, bowlId, movieId, movie: { id: movieId } });
    }
    await loadBowlMovies();
    return result;
  }, [bowlId, loadBowlMovies]);

  const handleUndoWatched = useCallback(async (entryId) => {
    const result = await undoMovieWatched(entryId);
    if (result.ok) notifyBowlChange({ type: "context", bowlId });
    await loadBowlMovies();
    return result;
  }, [bowlId, loadBowlMovies]);

  const handleReaddMovie = useCallback(
    async (movieId) => {
      if (!bowlId || !movieId) {
        return addResult(false, "invalid_movie", "Choose a movie to re-add.");
      }
      const targetMovie = (bowl.watched || []).find((movie) =>
        [movie?.drawEventId, movie?.id, movie?.bowlMovieId].some(
          (candidateId) => String(candidateId || "") === String(movieId)
        )
      );
      const targetDrawEventId = targetMovie?.drawEventId || targetMovie?.id || movieId;

      if (!targetMovie) {
        console.error("[useBowl] Invalid re-add draw event id", { movieId });
        return addResult(false, "invalid_movie", "Could not re-add this movie.");
      }

      // A friend's movie from a one-night mix never comes back into this
      // bowl, so a full bowl or a copy already here does not stand in the way
      // of putting it back. The database enforces both for everything else.
      let isVisitingMovie = false;
      const sourceMovieId = targetMovie.bowlMovieId || targetMovie.source_bowl_movie_id;
      if (sourceMovieId) {
        try {
          const { data: sourceRows } = await supabase
            .from("bowl_movies")
            .select("id, mix_guest_id")
            .eq("id", sourceMovieId)
            .limit(1);
          isVisitingMovie = Array.isArray(sourceRows) && Boolean(sourceRows[0]?.mix_guest_id);
        } catch (lookupError) {
          // Unknown is treated as an ordinary slip: the checks below still hold.
          console.error("[useBowl] Failed to read the drawn slip", lookupError);
        }
      }

      if (!isVisitingMovie && (bowl.remaining || []).length >= MAX_UNDRAWN_MOVIES_PER_BOWL) {
        return addResult(
          false,
          "limit_reached",
          `Bowl is at the undrawn movie limit (${MAX_UNDRAWN_MOVIES_PER_BOWL}).`
        );
      }
      const targetTmdbId = isVisitingMovie ? null : getPositiveTmdbId(targetMovie);
      const activeDuplicate = targetTmdbId == null
        ? null
        : (bowl.remaining || []).find(
            (movie) => getPositiveTmdbId(movie) === targetTmdbId
          );
      if (activeDuplicate) {
        return addResult(
          false,
          "duplicate_movie",
          getDuplicateMovieMessage(targetMovie, activeDuplicate)
        );
      }

      const { error } = await supabase.rpc("return_bowl_draw_to_bowl", {
        p_draw_event_id: targetDrawEventId,
      });

      if (error) {
        const duplicateMovie = isDuplicateMovieError(error);
        if (!duplicateMovie) {
          console.error("[useBowl] Failed to re-add watched movie", error);
        }
        return addResult(
          false,
          duplicateMovie ? "duplicate_movie" : "add_failed",
          duplicateMovie
            ? getDuplicateMovieMessage(targetMovie, activeDuplicate)
            : describeNetworkError(error, "Could not re-add this movie. Please try again.")
        );
      }

      notifyBowlChange({ type: "context", bowlId });
      await loadBowlMovies();
      return addResult(true);
    },
    // `loadBowlMovies` refreshes the watched collection after the mutation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bowlId, bowl.remaining, loadBowlMovies]
  );

  // Owner-only, and enforced by the database; the screen decides whether to
  // offer it at all. Nothing comes back into the bowl and nobody's personal
  // history changes -- this only corrects what the bowl says it watched.
  const handleRemoveFromWatched = useCallback(
    async (drawEventId) => {
      if (!bowlId || !drawEventId) {
        return addResult(false, "invalid_movie", "Choose a watched movie to remove.");
      }

      const { error } = await supabase.rpc("remove_bowl_draw_from_history", {
        p_draw_event_id: drawEventId,
      });

      if (error) {
        console.error("[useBowl] Failed to remove watched movie", error);
        return addResult(
          false,
          "remove_failed",
          error.code === "42501"
            ? "Only the bowl owner can remove a movie from its watched history."
            : describeNetworkError(error, "Could not remove this movie from the watched history. Please try again.")
        );
      }

      notifyBowlChange({ type: "context", bowlId });
      await loadBowlMovies();
      return addResult(true);
    },
    [bowlId, loadBowlMovies]
  );

  return {
    bowl,
    isLoading,
    loadedBowlId,
    errorMessage,
    reload: loadBowlMovies,
    handleDraw,
    handleAddMovie,
    handleUpdateMovieNote,
    handleSetMoviePin,
    handleDeleteMovie,
    handleMarkWatched,
    handleUndoWatched,
    handleReaddMovie,
    handleRemoveFromWatched,
    filterMetadataFetchers,
  };
}
