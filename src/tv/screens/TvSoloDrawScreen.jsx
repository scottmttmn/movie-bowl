import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import bowlImage from "../../assets/movie-bowl.webp";
import BowlIllustration from "../../components/BowlIllustration";
import FilmStripGlyph from "../../components/FilmStripGlyph";
import useDeviceDrawSettings from "../../hooks/useDeviceDrawSettings";
import useDrawPoolCount, { DRAW_POOL_STATUS } from "../../hooks/useDrawPoolCount";
import useDrawProviderLinks from "../../hooks/useDrawProviderLinks";
import useSoloDraw from "../../hooks/useSoloDraw";
import useSoloDrawReveal from "../../hooks/useSoloDrawReveal";
import SoloDrawReveal from "../../components/SoloDrawReveal";
import useSoloDrawPool from "../../hooks/useSoloDrawPool";
import useUserStreamingServices from "../../hooks/useUserStreamingServices";
import { fetchMovieFilterMetadata } from "../../lib/movieFilterMetadata";
import { fetchStreamingProviders } from "../../lib/streamingProviders";
import { fetchMovieTrailer, resolveEligiblePreviewIds } from "../../lib/theaterPreviews";
import { getTmdbMovieDetails } from "../../lib/tmdbApi";
import { clampTheaterTrailerCount } from "../../utils/drawSettings";
import { getProviderLogoUrl } from "../../utils/getProviderLogoUrl";
import { getServiceLogoPath } from "../../utils/providerLogos";
import { getDisplayInitial, getProfileDisplayName } from "../../utils/profileIdentity";
import { getStreamingMode, getStreamingModeSettings } from "../utils/streamingMode";
import {
  buildSoloPreviewPool,
  filterSoloPoolByScope,
  getSoloDrawGroups,
  groupSoloCandidatesByTitle,
} from "../../utils/soloDrawSelection";
import {
  buildTrailerQueue,
  readRecentTrailers,
  rememberTrailers,
} from "../../utils/theaterQueue";
import {
  getAutoStartMode,
  getAutoStartSurface,
  resolvePreferredLaunchTarget,
  resolveRentTarget,
} from "../../utils/webLaunch";
import { isTvAppRentalLink } from "../../utils/rentalStores";
import TvBrand from "../components/TvBrand";
import TvSoloScopeSheet from "../components/TvSoloScopeSheet";
import { TvRevealScreen } from "../components/TvDrawExperience";
import TvTheaterPreroll from "../components/TvTheaterPreroll";
import TvLengthButton from "../components/TvLengthButton";
import TvTheaterToggle from "../components/TvTheaterToggle";
import TheaterCurtains, { TheaterRevealCurtains } from "../../components/TheaterCurtains";
import useProviderLaunchError from "../hooks/useProviderLaunchError";
import useTvSpatialNavigation from "../hooks/useTvSpatialNavigation";
import {
  clearExternalReturn,
  readExternalReturn,
  rememberExternalReturn,
} from "../utils/externalReturn";
import {
  buildTvDrawOptions,
  getAvailableDrawGenres,
} from "../utils/drawOptions";

const MAX_PREVIEW_WAIT_MS = 2500;
const SOLO_RETURN_KEY = "solo";
// Enough to show the set without turning the line into a logo parade.
const MAX_SUMMARY_SERVICE_LOGOS = 3;

const SOLO_FILTER_METADATA_FETCHERS = {
  fetchMovieDetails: getTmdbMovieDetails,
  fetchProviders: fetchStreamingProviders,
  fetchFilterMetadata: fetchMovieFilterMetadata,
  // Same reason as the group stage: this screen has no opt-in to offer either,
  // and a pool it declined to count is one the line below simply cannot state.
  autoRunLookups: true,
};

async function enrichSoloMovie(movie) {
  const tmdbId = Number(movie?.tmdb_id ?? movie?.id);
  const watchedOn = movie?.watched_on ?? movie?.watchedOn ?? null;
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    return { ...movie, watched_on: watchedOn };
  }

  const existingProviderData = {
    providers: movie?.streamingProviders || [],
    providerLogos: movie?.streamingProviderLogos || {},
    availability: movie?.streamingAvailability || {},
    watchUrl: movie?.streamingWatchUrl || null,
    status: movie?.streamingProviderStatus || "unavailable",
    region: movie?.streamingRegion || "US",
    fetchedAt: movie?.streamingFetchedAt || null,
  };
  const [detailsResult, providersResult] = await Promise.allSettled([
    getTmdbMovieDetails(tmdbId),
    fetchStreamingProviders(tmdbId),
  ]);

  if (detailsResult.status === "rejected") {
    console.error("[TvSoloDrawScreen] Failed to load movie details", detailsResult.reason);
  }
  if (providersResult.status === "rejected") {
    console.error("[TvSoloDrawScreen] Failed to load streaming providers", providersResult.reason);
  }

  const details = detailsResult.status === "fulfilled" ? detailsResult.value : null;
  const providerData =
    providersResult.status === "fulfilled" ? providersResult.value : existingProviderData;

  return {
    ...(details || {}),
    ...movie,
    watched_on: watchedOn,
    streamingProviders: providerData.providers || [],
    streamingProviderLogos: providerData.providerLogos || {},
    streamingAvailability: providerData.availability || {},
    streamingWatchUrl: providerData.watchUrl || null,
    streamingProviderStatus: providerData.status || "ready",
    streamingRegion: providerData.region || "US",
    streamingFetchedAt: providerData.fetchedAt || null,
  };
}

function pluralize(count, singular, plural = `${singular}s`) {
  return count === 1 ? singular : plural;
}

export default function TvSoloDrawScreen({ userId }) {
  const navigate = useNavigate();
  const {
    rows,
    bowls,
    isLoading: isPoolLoading,
    errorMessage: poolErrorMessage,
    reload,
    removeRows,
  } = useSoloDrawPool(userId);
  const {
    streamingServices,
    displayName,
    defaultDrawSettings: accountDrawSettings,
    loading: isPreferencesLoading,
    loadError: preferencesLoadError,
  } = useUserStreamingServices();
  const {
    settings,
    overriddenSettings,
    isPersisted: areTvSettingsPersisted,
    setOverride: setTvSetting,
    setOverrides: setTvSettings,
  } = useDeviceDrawSettings(userId, accountDrawSettings);
  const {
    draw,
    retrySave,
    dismissResult,
    clearError,
    isDrawing,
    result,
    errorMessage: drawErrorMessage,
    canRetrySave,
  } = useSoloDraw();

  const [showScopeSheet, setShowScopeSheet] = useState(false);
  // Session-only, like the web screen's scope: a television is a shared object,
  // and a bowl somebody excluded on Tuesday must not still be missing when
  // another person draws on Friday.
  const [scopeOverride, setScopeOverride] = useState(null);
  const [showDrawConfirm, setShowDrawConfirm] = useState(false);
  const { revealRun, isRevealing: isPreparingReveal, revealCommittedDraw } = useSoloDrawReveal({ minimumMs: 1800 });
  // Where the curtains around the draw stood when it began, so the screen-wide
  // pair can grow out of them.
  const [curtainOrigin, setCurtainOrigin] = useState(null);
  const [drawnMovie, setDrawnMovie] = useState(() => readExternalReturn(SOLO_RETURN_KEY));
  const [showTrailer, setShowTrailer] = useState(false);
  const [trailerQueue, setTrailerQueue] = useState([]);
  const [isTheaterPending, setIsTheaterPending] = useState(false);
  const [isTheaterPlaying, setIsTheaterPlaying] = useState(false);
  const theaterRef = useRef(null);
  const { launchError, clearLaunchError, noteLaunch } = useProviderLaunchError();
  const providerLaunchMessage = launchError?.message || null;
  const drawBowlRef = useRef(null);
  const theaterRequestRef = useRef(0);

  const bowlIds = useMemo(() => bowls.map((bowl) => bowl.id), [bowls]);
  const selectedBowlIds = scopeOverride ?? bowlIds;
  const scopedRows = useMemo(
    () => filterSoloPoolByScope(rows, selectedBowlIds),
    [rows, selectedBowlIds]
  );
  const postersByBowl = useMemo(() => {
    const posters = {};
    rows.forEach((row) => {
      if (!row?.bowl_id) return;
      const bowlPosters = posters[row.bowl_id] || (posters[row.bowl_id] = []);
      if (row.poster_path && bowlPosters.length < 3) bowlPosters.push(row);
    });
    return posters;
  }, [rows]);
  const availableGenres = useMemo(
    () => getAvailableDrawGenres(scopedRows),
    [scopedRows]
  );
  const drawOptions = useMemo(
    () => buildTvDrawOptions(settings, streamingServices, availableGenres),
    [settings, streamingServices, availableGenres]
  );
  const {
    status: drawPoolStatus,
    poolCount,
    eligibleMovieIds,
    streamingMatch,
  } = useDrawPoolCount(scopedRows, drawOptions, SOLO_FILTER_METADATA_FETCHERS);
  const distinctTitleCount = useMemo(
    () => groupSoloCandidatesByTitle(scopedRows).length,
    [scopedRows]
  );
  // Counted the same way as the pool it describes: the filters answer in rows,
  // and a row is not a title -- a movie sitting in three bowls survives them
  // three times but still has one chance. Through the selector's own helper,
  // so an eligible pin shrinks this to the pins the way it shrinks the draw --
  // the phone reads the same number, and the two cannot disagree about a draw
  // they run with identical code.
  const drawableTitleCount = useMemo(() => {
    if (!Array.isArray(eligibleMovieIds)) return getSoloDrawGroups(scopedRows).length;
    const eligible = new Set(eligibleMovieIds.map((id) => String(id)));
    return getSoloDrawGroups(scopedRows.filter((row) => eligible.has(String(row.id)))).length;
  }, [eligibleMovieIds, scopedRows]);
  // Mid-count the filters have not answered yet, so the pool is not this
  // screen's to describe: one number that waits beats two that guess.
  const isFilteredCountReady =
    (drawPoolStatus === DRAW_POOL_STATUS.ready ||
      drawPoolStatus === DRAW_POOL_STATUS.unfiltered) &&
    drawableTitleCount < distinctTitleCount;
  const streamingMode = getStreamingMode(settings);
  // The service the resolved pool actually landed on, not the account's rank 1.
  // They differ whenever nothing on the top service survives the filters: the
  // draw falls through to the next one down, and a line that showed rank 1
  // regardless would be naming a service the draw is not using. Same value the
  // group stage's rail reads, so the two surfaces cannot disagree.
  const drawingService = streamingMatch?.topService || null;
  // "All" weights every service the same, so there is no service to name -- the
  // line shows the set it is drawing from instead of picking one to stand for
  // the rest.
  const summaryServices = useMemo(() => {
    if (streamingMode === "off") return [];
    if (streamingMode === "all") return streamingServices;
    return drawingService ? [drawingService] : [];
  }, [streamingMode, streamingServices, drawingService]);
  const summaryServiceLogos = useMemo(
    () =>
      summaryServices.slice(0, MAX_SUMMARY_SERVICE_LOGOS).map((service) => ({
        service,
        logoUrl: getProviderLogoUrl(getServiceLogoPath(service), "w92"),
      })),
    [summaryServices]
  );
  const hiddenSummaryServiceCount = Math.max(
    0,
    summaryServices.length - MAX_SUMMARY_SERVICE_LOGOS
  );
  const filteredOut =
    drawPoolStatus === DRAW_POOL_STATUS.ready && poolCount === 0;
  const isBusy = isDrawing || isPreparingReveal;
  const isTheaterModeEnabled = Boolean(settings.theaterModeEnabled);
  const theaterTrailerCount = clampTheaterTrailerCount(settings.theaterTrailerCount);
  const providerMovie = drawnMovie || result;
  const providerBowlId = providerMovie?.bowl_id || null;
  const { providerLinks, startLookup: startProviderLookup } = useDrawProviderLinks(
    providerBowlId,
    providerMovie
  );
  const preferredWebLaunchCandidate = useMemo(() => {
    if (!drawnMovie) return null;

    return resolvePreferredLaunchTarget({
      providerLinks,
      userServices: streamingServices,
      movieProviders: drawnMovie.streamingProviders || [],
      title: drawnMovie.title || "",
    });
  }, [drawnMovie, providerLinks, streamingServices]);
  // Until the account's services and "Rent from" choice have actually loaded,
  // the defaults would offer a paid rental to someone who streams the movie or
  // turned rentals off, so the TV offers none.
  const rentCandidate = useMemo(() => {
    if (!drawnMovie || isPreferencesLoading || preferencesLoadError) return null;

    return resolveRentTarget({
      providerLinks,
      rentFrom: accountDrawSettings?.rentFrom,
      userServices: streamingServices,
      movieProviders: drawnMovie.streamingProviders || [],
      availabilityStatus: drawnMovie.streamingProviderStatus,
      acceptLink: isTvAppRentalLink,
    });
  }, [
    drawnMovie,
    isPreferencesLoading,
    preferencesLoadError,
    providerLinks,
    streamingServices,
    accountDrawSettings?.rentFrom,
  ]);

  const leaveSolo = useCallback(() => {
    clearExternalReturn();
    navigate("/tv/bowls", { state: { focus: "solo" } });
  }, [navigate]);

  const endTheater = useCallback(() => {
    setIsTheaterPlaying(false);
    setIsTheaterPending(false);
    rememberTrailers(trailerQueue);
  }, [trailerQueue]);

  const closeReveal = useCallback(() => {
    theaterRequestRef.current += 1;
    clearExternalReturn();
    endTheater();
    setTrailerQueue([]);
    setShowTrailer(false);
    setDrawnMovie(null);
    clearLaunchError();
    dismissResult();
  }, [clearLaunchError, dismissResult, endTheater]);

  useEffect(
    () => () => {
      theaterRequestRef.current += 1;
    },
    []
  );

  const beginProviderLaunch = useCallback(() => {
    clearLaunchError();
    rememberExternalReturn({ bowlId: SOLO_RETURN_KEY, movie: drawnMovie });
  }, [clearLaunchError, drawnMovie]);

  const autoStartCandidate =
    getAutoStartMode({
      surface: getAutoStartSurface({ userAgent: window.navigator?.userAgent }),
      launchCandidate: preferredWebLaunchCandidate,
      launchError: providerLaunchMessage,
    }) === "window"
      ? preferredWebLaunchCandidate
      : null;

  // The lights stay down through a hand-off: the preroll lifts them behind
  // the provider app a moment later and ends through onFinish.
  const completeTheater = useCallback(() => {
    if (!autoStartCandidate) {
      endTheater();
      return;
    }
    beginProviderLaunch();
    noteLaunch(autoStartCandidate.url);
    window.open(autoStartCandidate.url, "_blank", "noopener,noreferrer");
  }, [autoStartCandidate, beginProviderLaunch, endTheater, noteLaunch]);

  const startTheater = async (movie, drawPool, options) => {
    const requestId = ++theaterRequestRef.current;
    setTrailerQueue([]);
    setIsTheaterPending(true);

    let timeoutId;
    try {
      const queuePromise = resolveEligiblePreviewIds({
        movies: drawPool,
        drawOptions: options,
        fetchers: SOLO_FILTER_METADATA_FETCHERS,
      })
        .then((eligibleMovieIds) =>
          buildSoloPreviewPool(drawPool, {
            eligibleMovieIds,
            excludeMovie: movie,
          })
        )
        .then((previewPool) =>
          buildTrailerQueue({
            movies: previewPool.movies,
            eligibleMovieIds: previewPool.eligibleMovieIds,
            excludeMovieId: movie.id,
            count: theaterTrailerCount,
            recentTrailers: readRecentTrailers(),
            fetchTrailer: fetchMovieTrailer,
          })
        );
      const timeoutPromise = new Promise((resolve) => {
        timeoutId = window.setTimeout(() => resolve(null), MAX_PREVIEW_WAIT_MS);
      });
      const queue = await Promise.race([queuePromise, timeoutPromise]);

      if (requestId !== theaterRequestRef.current) return;
      setIsTheaterPending(false);
      if (!Array.isArray(queue) || queue.length === 0) return;
      setTrailerQueue(queue);
      setIsTheaterPlaying(true);
    } catch (error) {
      console.error("[TvSoloDrawScreen] Failed to build the preview queue", error);
      if (requestId === theaterRequestRef.current) setIsTheaterPending(false);
    } finally {
      window.clearTimeout(timeoutId);
    }
  };

  const revealSoloDraw = async (drawAction, drawPool, options) => {
    setCurtainOrigin(
      drawBowlRef.current?.closest(".tv-solo-action")?.querySelector(".theater-curtains")?.getBoundingClientRect() || null
    );
    clearExternalReturn();
    setShowDrawConfirm(false);
    clearLaunchError();
    const preparedMovie = await revealCommittedDraw(drawAction, {
      originRect: drawBowlRef.current?.querySelector(".bowl-illustration-image")?.getBoundingClientRect() || null,
      prepareMovie: (movie) => {
        // Remove committed copies from the held pool before another draw.
        removeRows((movie.removedCopies || []).map((copy) => copy.id));
        startProviderLookup(movie);
        return enrichSoloMovie(movie);
      },
    });
    if (!preparedMovie) return;
    setDrawnMovie(preparedMovie);
    if (isTheaterModeEnabled) {
      void startTheater(preparedMovie, drawPool, options);
    }
  };

  const performDraw = () => {
    if (
      isBusy ||
      isPoolLoading ||
      isPreferencesLoading ||
      poolErrorMessage ||
      filteredOut ||
      scopedRows.length === 0
    ) {
      return;
    }

    const drawPool = [...scopedRows];
    const options = { ...drawOptions };
    void revealSoloDraw((callbacks) => draw(drawPool, options, callbacks), drawPool, options);
  };

  const retryPendingSave = () => {
    if (!canRetrySave || isBusy) return;
    const drawPool = [...scopedRows];
    const options = { ...drawOptions };
    void revealSoloDraw(retrySave, drawPool, options);
  };

  useTvSpatialNavigation({
    scopeKey: [
      "solo",
      isPoolLoading,
      isPreferencesLoading,
      showDrawConfirm,
      showScopeSheet,
      selectedBowlIds.join(","),
      isBusy,
      drawnMovie?.id || "",
      showTrailer,
      isTheaterPlaying,
      isTheaterPending,
      canRetrySave,
      Boolean(poolErrorMessage),
      Boolean(providerLaunchMessage),
    ].join(":"),
    onBack: () => {
      if (isBusy) return;
      if (isTheaterPlaying) {
        // The lights come up on the way out; with no overlay to ask, just end.
        if (!theaterRef.current?.leave?.()) endTheater();
        return;
      }
      if (showScopeSheet) {
        setShowScopeSheet(false);
        return;
      }
      if (showDrawConfirm) {
        setShowDrawConfirm(false);
        return;
      }
      if (showTrailer) {
        setShowTrailer(false);
        return;
      }
      if (canRetrySave) {
        clearError();
        return;
      }
      if (drawnMovie) {
        closeReveal();
        return;
      }
      leaveSolo();
    },
  });

  if (isBusy) {
    return (
      <main>
        {isTheaterModeEnabled && <TheaterRevealCurtains origin={curtainOrigin} />}
        {revealRun && <SoloDrawReveal run={revealRun} presentation="tv" />}
      </main>
    );
  }

  if (drawnMovie) {
    return (
      <>
        <TvRevealScreen
          bowlName="Solo Draw"
          movie={drawnMovie}
          isPreparingPreviews={isTheaterPending}
          showTrailer={showTrailer}
          isDialogOpen={isTheaterPlaying}
          webLaunchCandidate={preferredWebLaunchCandidate}
          rentCandidate={rentCandidate}
          providerLaunchMessage={providerLaunchMessage}
          providerLaunchFailedUrl={launchError?.url}
          onProviderLaunch={beginProviderLaunch}
          onCloseTrailer={() => setShowTrailer(false)}
          onToggleTrailer={() => setShowTrailer((current) => !current)}
          noteAuthor={getProfileDisplayName({ display_name: displayName }, userId)}
        />
        {isTheaterPlaying && (
          <TvTheaterPreroll
            queue={trailerQueue}
            featureTitle={drawnMovie.title}
            featureServiceName={autoStartCandidate?.serviceName}
            handsOff={Boolean(autoStartCandidate)}
            captions={Boolean(settings.prerollCaptionsEnabled)}
            ref={theaterRef}
            onFinish={endTheater}
            onComplete={completeTheater}
          />
        )}
      </>
    );
  }

  const drawDisabled =
    isPoolLoading ||
    isPreferencesLoading ||
    Boolean(poolErrorMessage) ||
    filteredOut ||
    rows.length === 0 ||
    canRetrySave;
  const isBehindDialog = showDrawConfirm || canRetrySave || showScopeSheet;

  return (
    <main className="tv-page tv-solo-page">
      <div aria-hidden={isBehindDialog ? "true" : undefined} inert={isBehindDialog}>
        <header className="tv-topbar" data-tv-nav-region="solo-header">
          <TvBrand />
          <button
            type="button"
            className="tv-text-button"
            data-tv-focusable
            data-tv-nav-group="solo-header"
            onClick={leaveSolo}
          >
            ← Choose a bowl
          </button>
        </header>

        <section
          className="tv-solo-stage"
          data-theater={isTheaterModeEnabled ? "true" : undefined}
          aria-labelledby="tv-solo-title"
        >
          {/* Laid out like a bowl's own page: the name, then the person
              this draw is for where a bowl shows how it picks. */}
          <div className="tv-tonight-heading">
            <h1 id="tv-solo-title" className="tv-tonight-title">Solo Draw</h1>
            <span className="tv-solo-entry-mark" aria-hidden="true">
              {getDisplayInitial(getProfileDisplayName({ display_name: displayName }, userId))}
            </span>
          </div>

          <div className="tv-solo-action" data-tv-nav-region="solo-stage">
            {!isPreferencesLoading && <TheaterCurtains enabled={isTheaterModeEnabled} />}
            <button
              ref={drawBowlRef}
              type="button"
              className="tv-solo-draw-button"
              data-tv-focusable
              data-tv-autofocus={!poolErrorMessage ? "true" : undefined}
              data-tv-nav-group="solo-draw"
              disabled={drawDisabled}
              onClick={() => {
                clearError();
                setShowDrawConfirm(true);
              }}
            >
              <BowlIllustration className="tv-solo-draw-bowl" />
              <span>Draw for myself</span>
            </button>

            {/* The readout is the control. One line says what the draw is
                working from, and selecting it opens the sheet that changes it --
                so the resting screen gains a sentence and a single D-pad stop
                rather than a column of controls beside the draw target. */}
            {!isPoolLoading && !poolErrorMessage && rows.length > 0 && (
              <button
                type="button"
                className="tv-solo-pool-summary"
                data-tv-focusable
                data-tv-nav-group="solo-draw"
                onClick={() => setShowScopeSheet(true)}
              >
                <span className="tv-solo-summary-counts" aria-hidden="true">
                  <span className="tv-solo-summary-titles">
                    <FilmStripGlyph />
                    <strong>{isFilteredCountReady ? drawableTitleCount : distinctTitleCount}</strong>
                    {isFilteredCountReady && drawableTitleCount < distinctTitleCount && (
                      <span className="tv-solo-summary-total">/{distinctTitleCount}</span>
                    )}
                  </span>
                  <span>
                    <span className="tv-solo-summary-bowl" style={{ backgroundImage: `url(${bowlImage})` }} />
                    <strong>{selectedBowlIds.length}</strong>
                  </span>
                </span>
                <span className="sr-only">
                  {isFilteredCountReady ? (
                    <>
                      <strong>{drawableTitleCount}</strong> of{" "}
                      <strong>{distinctTitleCount}</strong>{" "}
                      {pluralize(distinctTitleCount, "title")}
                    </>
                  ) : (
                    <>
                      <strong>{distinctTitleCount}</strong>{" "}
                      {pluralize(distinctTitleCount, "title")}
                    </>
                  )}{" "}
                  across <strong>{selectedBowlIds.length}</strong>{" "}
                  {pluralize(selectedBowlIds.length, "bowl")}
                </span>
                {/* The count is the label; this says what pressing it does,
                    which a sighted person reads from the sheet opening and a
                    screen reader cannot. */}
                <span className="sr-only">Change bowls and streaming</span>
                {summaryServiceLogos.length > 0 && (
                  <span className="tv-solo-summary-service">
                    {summaryServiceLogos.map(({ service, logoUrl }) =>
                      logoUrl ? (
                        <img key={service} src={logoUrl} alt={service} />
                      ) : (
                        <span key={service}>{service}</span>
                      )
                    )}
                    {hiddenSummaryServiceCount > 0 && (
                      <span className="tv-solo-summary-more">
                        +{hiddenSummaryServiceCount}
                      </span>
                    )}
                    {streamingMode === "top" && (
                      <span className="tv-solo-summary-first">first</span>
                    )}
                  </span>
                )}
              </button>
            )}

            {(isPoolLoading || isPreferencesLoading) && (
              <p className="tv-solo-status" role="status">
                Getting your movies ready…
              </p>
            )}
            {poolErrorMessage && (
              <div className="tv-solo-status tv-solo-status-error" role="alert">
                <p>{poolErrorMessage}</p>
                <button
                  type="button"
                  className="tv-button tv-button-secondary"
                  data-tv-focusable
                  data-tv-autofocus="true"
                  onClick={reload}
                >
                  Try again
                </button>
              </div>
            )}
            {!isPoolLoading && !poolErrorMessage && rows.length > 0 && scopedRows.length === 0 && (
              <p className="tv-solo-status">
                No bowls chosen. Open the line above to pick some.
              </p>
            )}
            {!isPoolLoading && !poolErrorMessage && rows.length === 0 && (
              <p className="tv-solo-status">
                You have no movies to draw. Add one from your phone, then come back.
              </p>
            )}
            {!isPoolLoading && !poolErrorMessage && filteredOut && (
              <p className="tv-solo-status">
                Your saved filters leave nothing to draw. Change them on your phone.
              </p>
            )}
            {drawErrorMessage && !canRetrySave && (
              <p className="tv-solo-status tv-solo-status-error" role="alert">
                {drawErrorMessage}
              </p>
            )}

            {!isPreferencesLoading && (
              <span className="tv-stage-toggles">
                <TvLengthButton
                  maxMinutes={settings.runtimeMaxMinutes}
                  minMinutes={settings.runtimeMinMinutes}
                  isOverridden={Object.prototype.hasOwnProperty.call(overriddenSettings, "runtimeMaxMinutes")}
                  onChange={setTvSetting}
                />
                <TvTheaterToggle
                  enabled={isTheaterModeEnabled}
                  previewCount={theaterTrailerCount}
                  isOverridden={Object.prototype.hasOwnProperty.call(
                    overriddenSettings,
                    "theaterModeEnabled"
                  )}
                  isCountOverridden={Object.prototype.hasOwnProperty.call(
                    overriddenSettings,
                    "theaterTrailerCount"
                  )}
                  onToggle={setTvSetting}
                />
              </span>
            )}
            {!areTvSettingsPersisted && (
              <p className="tv-stage-warning" role="status">
                This TV can&apos;t remember settings, so these last until it restarts.
              </p>
            )}
          </div>
        </section>
      </div>

      {showScopeSheet && (
        <TvSoloScopeSheet
          bowls={bowls}
          selectedBowlIds={selectedBowlIds}
          postersByBowl={postersByBowl}
          services={streamingServices}
          streamingMode={streamingMode}
          topService={drawingService}
          isStreamingOverridden={
            Object.prototype.hasOwnProperty.call(overriddenSettings, "prioritizeStreaming") ||
            Object.prototype.hasOwnProperty.call(overriddenSettings, "useStreamingRank")
          }
          onToggleBowl={(bowlId) =>
            setScopeOverride((previous) => {
              const current = previous ?? bowlIds;
              return current.includes(bowlId)
                ? current.filter((id) => id !== bowlId)
                : [...current, bowlId];
            })
          }
          onSelectAllBowls={() => setScopeOverride(bowlIds)}
          onChangeStreamingMode={(mode) => setTvSettings(getStreamingModeSettings(mode))}
          onClose={() => setShowScopeSheet(false)}
        />
      )}

      {showDrawConfirm && (
        <div className="tv-dialog-backdrop" role="presentation">
          <section
            className="tv-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tv-solo-confirm-title"
          >
            <BowlIllustration className="tv-dialog-bowl" />
            <h2 id="tv-solo-confirm-title">Draw for myself?</h2>
            <div className="tv-dialog-actions">
              <button
                type="button"
                className="tv-button tv-button-quiet"
                data-tv-focusable
                data-tv-nav-group="solo-draw-dialog"
                onClick={() => setShowDrawConfirm(false)}
              >
                Not yet
              </button>
              <button
                type="button"
                className="tv-button tv-button-primary"
                data-tv-focusable
                data-tv-nav-group="solo-draw-dialog"
                data-tv-autofocus="true"
                onClick={performDraw}
              >
                Draw
              </button>
            </div>
          </section>
        </div>
      )}

      {canRetrySave && (
        <div className="tv-dialog-backdrop" role="presentation">
          <section
            className="tv-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="tv-solo-save-title"
          >
            <p className="tv-kicker">Pick not revealed</p>
            <h2 id="tv-solo-save-title">Couldn&apos;t save this draw.</h2>
            <p>{drawErrorMessage}</p>
            <div className="tv-dialog-actions">
              <button
                type="button"
                className="tv-button tv-button-quiet"
                data-tv-focusable
                data-tv-nav-group="solo-save-dialog"
                onClick={clearError}
              >
                Cancel
              </button>
              <button
                type="button"
                className="tv-button tv-button-primary"
                data-tv-focusable
                data-tv-nav-group="solo-save-dialog"
                data-tv-autofocus="true"
                onClick={retryPendingSave}
              >
                Retry saving
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
