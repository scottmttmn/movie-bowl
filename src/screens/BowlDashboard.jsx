import { useEffect, useId, useMemo, useRef, useState } from "react";
import HoldToDrawButton from "../components/HoldToDrawButton";
import BowlStatLine from "../components/BowlStatLine";
import WatchedMoviesStrip from "../components/WatchedMoviesStrip";
import StarterPackOffer, { StarterPackOfferPlaceholder } from "../components/StarterPackOffer";
import { getProfileDisplayName } from "../utils/profileIdentity";
import { STARTER_PACK_SHELF_HASH } from "../utils/starterPacks";
import { fetchStarterPackPeople } from "../lib/starterPacks";
import MyMoviesStrip from "../components/MyMoviesStrip";
import { HeaderSearchButton } from "../components/ListSearch";
import { LIST_SEARCH_THRESHOLD } from "../utils/listSearch";
import SectionChevron from "../components/SectionChevron";
import { readSectionOpen, writeSectionOpen } from "../utils/sectionVisibility";
import MovieStripSkeleton from "../components/MovieStripSkeleton";
import AddMovieButton from "../components/AddMovieButton";
import RatingRangeLadder from "../components/RatingRangeLadder";
import GenreFilterChips from "../components/GenreFilterChips";
import { GENRE_MODES } from "../utils/genreModes";
import useRatingStacks from "../hooks/useRatingStacks";
import BowlIllustration from "../components/BowlIllustration";
import DrawMethodInfoModal from "../components/DrawMethodInfoModal";
import ConfirmDialog from "../components/ConfirmDialog";
import useConfirm from "../hooks/useConfirm";
import { getPosterUrl } from "../utils/getPosterUrl";
import BowlPeopleSheet from "../components/BowlPeopleSheet";
import { buildBowlPeopleRows } from "../utils/bowlPeople";
import useWhoIsHere from "../hooks/useWhoIsHere";
import useDrawForMyself from "../hooks/useDrawForMyself";
import SoloDrawReveal from "../components/SoloDrawReveal";
import { buildSoloPreviewPool, widenGenreFilterToPool } from "../utils/soloDrawSelection";
import { filterPresentMovies, isOnlyMeHere } from "../utils/whoIsHere";
import BowlPicker from "../components/BowlPicker";
import CreateBowlModal from "../components/CreateBowlModal";
import useCreateBowl from "../hooks/useCreateBowl";
import useUserBowls from "../hooks/useUserBowls";
import useBowl from "../hooks/useBowl";
import useBowlPeople from "../hooks/useBowlPeople";
import useBowlMix from "../hooks/useBowlMix";
import useSkipSeen from "../hooks/useSkipSeen";
import { filterActiveMixMovies, mixGuestKey } from "../utils/bowlMix";
import useRotationQueue from "../hooks/useRotationQueue";
import { getRotationTurns } from "../utils/rotationTurns";
import { getDrawablePoolMovies } from "../utils/drawPool";
import useDrawProviderLinks from "../hooks/useDrawProviderLinks";
import useUserStreamingServices from "../hooks/useUserStreamingServices";
import useDeviceDrawSettings from "../hooks/useDeviceDrawSettings";
import TheaterModeToggle from "../components/TheaterModeToggle";
import TheaterPreroll from "../components/TheaterPreroll";
import { buildTrailerQueue, readRecentTrailers, rememberTrailers } from "../utils/theaterQueue";
import { fetchMovieTrailer, resolveEligiblePreviewIds } from "../lib/theaterPreviews";
import { clampTheaterTrailerCount } from "../utils/drawSettings";
import { WEB_SURFACE_DEFAULTS } from "../utils/deviceDrawSettings";
import useAutosave from "../hooks/useAutosave";
import AutosaveStatus from "../components/AutosaveStatus";
import { STREAMING_MATCH_STATUS } from "../utils/streamingMatchSummary";
import useDrawPoolCount, { DRAW_POOL_STATUS } from "../hooks/useDrawPoolCount";
import useMyMovieEligibility, { MY_MOVIE_ELIGIBILITY_STATUS } from "../hooks/useMyMovieEligibility";
import WatchedItSheet from "../components/WatchedItSheet";
import WatchedItNotice from "../components/WatchedItNotice";
import TicketGlyph from "../components/TicketGlyph";
import { describeSkippedRestores } from "../lib/soloDraw";
import AddMovieModal from "../components/AddMovieModal";
import DrawAnimationModal from "../components/DrawAnimationModal";
import DrawRevealStage from "../components/DrawRevealStage";
import {
  DRAW_REVEAL_FALLBACK_OPEN_MS,
  getDrawRevealAnnouncement,
  getDrawRevealPreview,
  getDrawRevealTimeline,
} from "../utils/drawReveal";
import { Link, useNavigate, useParams } from "react-router-dom";
import { isStarterPackMovie } from "../utils/drawBuckets";
import { supabase } from "../lib/supabase";
import { startRead } from "../utils/startRead";
import { getTmdbMovieDetails } from "../lib/tmdbApi";
import { fetchStreamingProviders } from "../lib/streamingProviders";
import { MAX_BOWLS_PER_USER, MAX_UNDRAWN_MOVIES_PER_BOWL } from "../utils/appLimits";
import { canReturnDrawToBowl } from "../utils/watchHistory";
import { describeStatLine } from "../utils/drawReadout";
import { getRememberedValueFor, readRememberedReadout, rememberReadout } from "../utils/rememberedReadouts";
import { MPAA_RATING_OPTIONS } from "../utils/movieRatings";
import { matchUserServices } from "../utils/streamingServices";
import { getAutoStartMode, getAutoStartSurface, resolvePreferredLaunchTarget, resolveRentTarget } from "../utils/webLaunch";
import useBowlAdd from "../hooks/useBowlAdd";
import { fetchOwnDrawWatchEntry, updateOwnWatchComment } from "../lib/watchComments";
import useBowlWatchedRatings from "../hooks/useBowlWatchedRatings";
import useHowWasIt from "../hooks/useHowWasIt";
import HowWasItCard, { HowWasItPlaceholder } from "../components/HowWasItCard";
import { notifyBowlChange } from "../lib/bowlChanges";
import useBowlLiveDraw from "../hooks/useBowlLiveDraw";
import useSlipDrops from "../hooks/useSlipDrops";
import TelevisionGlyph from "../components/TelevisionGlyph";
import { buildLiveDraw, findAnnouncedDraw, verifyAnnouncedReveal } from "../utils/liveDraw";
import GearGlyph from "../components/GearGlyph";
import HomeGlyph from "../components/HomeGlyph";
import RuntimeRangeSlider from "../components/RuntimeRangeSlider";
import FinishByPicker from "../components/FinishByPicker";
import useFinishBy from "../hooks/useFinishBy";
import { applyFinishBy, endsAtForLength } from "../utils/finishBy";
import FilterRow from "../components/FilterRow";
import SlipSheet from "../components/SlipSheet";
import { BowlKindProvider } from "../context/BowlKindContext";
import { countSlips, getBowlKindWords, getTagChoices, inBowlWords, isSlipKind, normalizeBowlEmoji, normalizeBowlKind } from "../utils/slips";
import { readExcludedTags, writeExcludedTags } from "../utils/tagFilters";
import TagFilterSheet from "../components/TagFilterSheet";
import StreamingPreferenceRows from "../components/StreamingPreferenceRows";
import { describeGenres, describeRatings, describeRuntime } from "../utils/filterSummaries";
import {
  DEFAULT_DRAW_SETTINGS,
  RUNTIME_FILTER_MAX_MINUTES,
  RUNTIME_FILTER_MIN_MINUTES,
} from "../utils/drawSettings";
import { DEFAULT_DRAW_METHOD, getDrawMethod, normalizeDrawMethod } from "../utils/drawMethods";
import useOwnedMovie, { useLiveOwnedProviders } from "../hooks/useOwnedMovies";


// Stable, so an empty room does not change the pool count's inputs each render.
const NO_AWAY_KEYS = Object.freeze([]);
const countTitles = (count) => (count === 1 ? "1 title" : `${count} titles`);
// Every movie filter reads TMDB metadata a slip does not have, so an
// anything bowl turns them all off and narrows by its own tags.
const SLIP_DRAW_FILTERS = Object.freeze({
  prioritizeByServices: false,
  prioritizeByServiceRank: false,
  userStreamingServices: [],
  ratingFilter: null,
  genreFilter: null,
  runtimeFilter: null,
});

// A draw for yourself says where the pick went, and -- when the account asks
// for copies to be removed -- that they are gone and where undo lives. Saying
// nothing would leave a title missing from bowls with nothing to explain it.
function describeDrawForMyself(movie) {
  const removed = (movie?.removedCopies || []).length;
  if (removed === 0) return "Saved to your watch history.";

  return removed === 1
    ? "Saved to your watch history, and your copy was removed from its bowl. Undo there within two hours to put it back."
    : `Saved to your watch history, and your ${removed} copies were removed from your bowls. Undo there within two hours to put them back.`;
}

export default function BowlDashboard() {
    const DRAW_ACCESS_MODE_ALL = "all_members";
    const DRAW_ACCESS_MODE_SELECTED = "selected_members";
    
    const { bowlId } = useParams();
    const [drawMethod, setDrawMethod] = useState(DEFAULT_DRAW_METHOD);
    const [installedStarterPack, setInstalledStarterPack] = useState(null);
    // The kind as the bowl's own row states it, read with its access, so a
    // slow or failed account context cannot leave a slip bowl drawing
    // as movies. Keyed by bowl so another bowl's answer never carries over.
    const [loadedBowlKind, setLoadedBowlKind] = useState(null);
    const {
      bowl,
      isLoading,
      loadedBowlId: bowlRowsBowlId,
      errorMessage,
      reload: reloadBowl,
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
    } = useBowl(bowlId, { drawMethod });

    const bowlAdd = useBowlAdd();
    const slipDrop = useSlipDrops(bowlAdd, bowlId);
    const [accessError, setAccessError] = useState(null);
    const [accessAttempt, setAccessAttempt] = useState(0);
    const [drawnMovie, setDrawnMovie] = useState(null);
    const [selectedDetailMovie, setSelectedDetailMovie] = useState(null);
    const [selectedDetailContext, setSelectedDetailContext] = useState(null);
    // "I watched it", open over the details of one of your movies; then what
    // it did, with its undo, kept to the bowl it happened in.
    const [markingWatchedId, setMarkingWatchedId] = useState(null);
    const [watchedNotice, setWatchedNotice] = useState(null);
    // Both closed until the account is known, then as that account left them
    // on this device.
    const [sections, setSections] = useState({ userId: null, myMovies: false, watched: false, touched: {} });
    const myMoviesBodyId = useId();
    const [prioritizeStreaming, setPrioritizeStreaming] = useState(false);
    const [useStreamingRank, setUseStreamingRank] = useState(true);
    const [selectedRatings, setSelectedRatings] = useState(MPAA_RATING_OPTIONS);
    const [includeUnknownRatings, setIncludeUnknownRatings] = useState(true);
    const [selectedGenres, setSelectedGenres] = useState(null);
    const [skippedGenres, setSkippedGenres] = useState([]);
    // Which way a genre tap narrows. Saved settings carry it only implicitly
    // (an "only" list or a skip list), so it is set from them on load.
    const [genreMode, setGenreMode] = useState(GENRE_MODES.skip);
    const [includeUnknownGenres, setIncludeUnknownGenres] = useState(true);
    const [runtimeMinMinutes, setRuntimeMinMinutes] = useState(RUNTIME_FILTER_MIN_MINUTES);
    const [runtimeMaxMinutes, setRuntimeMaxMinutes] = useState(RUNTIME_FILTER_MAX_MINUTES);
    const [includeUnknownRuntime, setIncludeUnknownRuntime] = useState(true);
    const [showDrawFilters, setShowDrawFilters] = useState(false);
    // Read for the account and bowl on screen; a change is kept beside the
    // key it was made under, so another bowl never borrows it.
    const [tagChange, setTagChange] = useState(null);
    const filterDialogRef = useRef(null);
    const [showRatingFilters, setShowRatingFilters] = useState(false);
    const [showGenreFilters, setShowGenreFilters] = useState(false);
    const [showRuntimeFilters, setShowRuntimeFilters] = useState(false);
    const [isDrawing, setIsDrawing] = useState(false);
    const [holdState, setHoldState] = useState("idle");
    // Everything the takeover reveal needs, gathered as the draw goes: the pool
    // before the request is sent, then the result. See DrawRevealStage.
    const [revealRun, setRevealRun] = useState(null);
    const [revealPhase, setRevealPhase] = useState("gather");
    const revealRunRef = useRef(null);
    const drawBowlRef = useRef(null);
    const [showDrawConfirm, setShowDrawConfirm] = useState(false);
    const [showMethodInfo, setShowMethodInfo] = useState(false);
    const [showPeople, setShowPeople] = useState(false);
    // "draw" when the sheet opened from the draw button: it then ends in Draw.
    const [peopleMode, setPeopleMode] = useState("list");
    // Counts openings of the people sheet: the roster is read ahead for the
    // draw, so each opening asks for a fresh read rather than trusting one
    // taken before someone joined.
    const [peopleOpenings, setPeopleOpenings] = useState(0);
    const openPeople = (mode) => {
      setPeopleMode(mode);
      setPeopleOpenings((count) => count + 1);
      setShowPeople(true);
    };
    const [bowlName, setBowlName] = useState("");
    const [bowlOwnerId, setBowlOwnerId] = useState(null);
    const [drawAccessMode, setDrawAccessMode] = useState(DRAW_ACCESS_MODE_ALL);
    const [drawAllowedUserIds, setDrawAllowedUserIds] = useState([]);
    // The app already knows who is signed in. Starting without it opened the
    // page as a stranger's for a moment -- sections closed, nothing remembered --
    // and then moved everything when the access read said the same name.
    const { userId: signedInUserId } = useUserBowls();
    const [currentUserId, setCurrentUserId] = useState(signedInUserId || null);
    // A tap that lands before the account is known still counts: it is kept,
    // and saved for that account once it arrives.
    if (currentUserId && sections.userId !== currentUserId) {
      const next = { userId: currentUserId, touched: {} };
      ["myMovies", "watched"].forEach((section) => {
        if (sections.userId === null && sections.touched[section]) {
          next[section] = sections[section];
          writeSectionOpen(section, sections[section], currentUserId);
        } else {
          next[section] = readSectionOpen(section, currentUserId);
        }
      });
      setSections(next);
    }
    const showMyMovies = sections.myMovies;
    // A search belongs to the bowl it was typed in and to the open section:
    // closing My Movies or moving to another bowl puts the whole list back.
    const [myMoviesSearch, setMyMoviesSearch] = useState(null);
    // The route keeps this screen mounted across bowls, so leaving the bowl
    // has to end the search rather than hide it until you come back.
    if (myMoviesSearch && myMoviesSearch.bowlId !== bowlId) {
      setMyMoviesSearch(null);
    }
    const isSearchingMyMovies = showMyMovies && myMoviesSearch?.bowlId === bowlId;
    const myMoviesQuery = isSearchingMyMovies ? myMoviesSearch.query : "";
    const showWatched = sections.watched;
    const toggleSection = (section) => {
      const next = !sections[section];
      if (section === "myMovies" && !next) setMyMoviesSearch(null);
      writeSectionOpen(section, next, currentUserId);
      setSections((prev) => ({ ...prev, [section]: next, touched: { ...prev.touched, [section]: true } }));
    };
    // Which bowl the access read last answered for. Until it has, nobody is
    // known to be unable to draw -- saying so anyway flashed a permission error
    // at the owner on every refresh.
    const [accessLoadedBowlId, setAccessLoadedBowlId] = useState(null);
    const isAccessKnown = accessLoadedBowlId === bowlId;
    const [memberIds, setMemberIds] = useState([]);
    const [addGuardMessage, setAddGuardMessage] = useState(null);
    const [myMoviesErrorMessage, setMyMoviesErrorMessage] = useState(null);
    const [readdErrorMessage, setReaddErrorMessage] = useState(null);
    const [pendingReaddMovie, setPendingReaddMovie] = useState(null);
    const [pendingRemoveWatchedMovie, setPendingRemoveWatchedMovie] = useState(null);
    const [isRemovingWatched, setIsRemovingWatched] = useState(false);
    const [isReadding, setIsReadding] = useState(false);
    const [didApplyDefaultDrawSettings, setDidApplyDefaultDrawSettings] = useState(false);
    const {
      streamingServices: userStreamingServices,
      displayName,
      defaultDrawSettings,
      loading: isLoadingUserPreferences,
      loadError: preferencesLoadError,
      reloadStreamingServices: reloadUserPreferences,
      saveDefaultDrawSettings,
      saveStreamingServices,
    } = useUserStreamingServices();
    // A draw for yourself may come from another of your bowls, and the lookup
    // is authorized against the bowl that holds the title.
    const { providerLinks, startLookup: startProviderLookup } = useDrawProviderLinks(
      drawnMovie?.isDrawForMyself ? drawnMovie.bowl_id || bowlId : bowlId,
      drawnMovie,
      userStreamingServices
    );

    // Tonight's finish time, kept on this device for the bowl. It is the
    // Length filter's longest end read off the clock, so while one is set it
    // stands in for the saved longest length and leaves the saved one alone
    // for when the evening is over (utils/finishBy.js).
    const finishBy = useFinishBy({ userId: currentUserId, scope: bowlId });
    const tonightRuntime = applyFinishBy(
      { minMinutes: runtimeMinMinutes, maxMinutes: runtimeMaxMinutes },
      finishBy.maxMinutes
    );
    const limitEndsAt = finishBy.endsAt ?? endsAtForLength(tonightRuntime.maxMinutes, finishBy.now);
    // Any is the absence of a limit, so it clears both readings of it.
    const chooseFinishBy = (endsAt) => {
      finishBy.setEndsAt(endsAt);
      if (endsAt === null) setRuntimeMaxMinutes(RUNTIME_FILTER_MAX_MINUTES);
    };

    const rememberedFilters = useMemo(() => ({
      prioritizeStreaming,
      useStreamingRank,
      selectedRatings,
      includeUnknownRatings,
      selectedGenres,
      skippedGenres,
      includeUnknownGenres,
      runtimeMinMinutes,
      runtimeMaxMinutes,
      includeUnknownRuntime,
    }), [prioritizeStreaming, useStreamingRank, selectedRatings, includeUnknownRatings,
      selectedGenres, skippedGenres, includeUnknownGenres, runtimeMinMinutes, runtimeMaxMinutes, includeUnknownRuntime]);
    const { status: filterSaveStatus, retry: retryFilterSave } = useAutosave({
      value: rememberedFilters,
      save: saveDefaultDrawSettings,
      enabled: didApplyDefaultDrawSettings && !isLoadingUserPreferences && !preferencesLoadError,
    });

    useEffect(() => {
      if (!showDrawFilters) return;
      const dialog = filterDialogRef.current;
      const previousFocus = document.activeElement;
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      dialog?.focus();
      const handleKeyDown = (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          setShowDrawFilters(false);
        }
        if (event.key !== "Tab") return;
        const controls = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href], select:not(:disabled)')];
        const first = controls[0];
        const last = controls.at(-1);
        if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      };
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.body.style.overflow = previousOverflow;
        document.removeEventListener("keydown", handleKeyDown);
        if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      };
    }, [showDrawFilters]);

    const isDrawFilteredByServices = prioritizeStreaming && userStreamingServices.length > 0;

    const navigate = useNavigate();

    // The account-wide bowl context already loads app-wide for the nav and
    // global Add; the picker is another reader of it, never a second query.
    const {
      bowls: accountBowls,
      isRemembered: isBowlContextRemembered,
      defaultBowlId,
      loading: isBowlContextLoading,
      error: bowlContextError,
      refresh: refreshBowlContext,
      setDefaultBowl,
      savingDefault,
    } = useUserBowls();
    const [isPickerOpen, setIsPickerOpen] = useState(false);
    const pickerTriggerRef = useRef(null);
    const [homeMessage, setHomeMessage] = useState(null);
    const [homeError, setHomeError] = useState(null);
    const accountBowl = accountBowls.find((entry) => entry.id === bowlId) || null;
    const currentBowlMemberCount = accountBowl?.memberCount ?? null;
    // The kind is fixed at creation. The bowl's own access read is the answer
    // the draw waits for; the account's bowl list only lets the page dress
    // itself before that read lands.
    const bowlKind = normalizeBowlKind(
      loadedBowlKind?.bowlId === bowlId
        ? loadedBowlKind.kind
        : accountBowls.find((entry) => entry.id === bowlId)?.kind
    );
    const isSlipBowl = isSlipKind(bowlKind);
    const bowlEmoji = isSlipKind(bowlKind)
      ? normalizeBowlEmoji(loadedBowlKind?.bowlId === bowlId
        ? loadedBowlKind.emoji
        : accountBowls.find((entry) => entry.id === bowlId)?.emoji)
      : null;
    const kindWords = getBowlKindWords(bowlKind);
    const ownedBowlCount = accountBowls.filter((entry) => entry.role === "Owner").length;
    const {
      actionMessage: createActionMessage,
      bowlName: newBowlName,
      close: closeCreateBowl,
      create: submitCreateBowl,
      errorMessage: createErrorMessage,
      inviteEmails: createInviteEmails,
      isCreating: isCreatingBowl,
      isLimitReached: isCreateBowlLimitReached,
      isOpen: isCreateBowlOpen,
      open: openCreateBowl,
      setBowlName: setNewBowlName,
      setInviteEmails: setCreateInviteEmails,
      kind: newBowlKind,
      setKind: setNewBowlKind,
      emoji: newBowlEmoji,
      setEmoji: setNewBowlEmoji,
    } = useCreateBowl({ ownedBowlCount, refresh: refreshBowlContext });
    const isCurrentBowlHome = Boolean(defaultBowlId) && defaultBowlId === bowlId;
    const knownBowlName = accountBowls.find((entry) => entry.id === bowlId)?.name || "";
    const displayBowlName = bowlName || knownBowlName;

    // Opening a bowl is a visit; it never moves the home designation. Push so
    // browser Back returns to the bowl the person came from -- the header no
    // longer has a Back button, so history is the only way back.
    const handleSelectBowl = (nextBowlId) => {
      setIsPickerOpen(false);
      if (nextBowlId !== bowlId) navigate(`/bowl/${nextBowlId}`);
    };

    const handleMakeHome = async () => {
      setHomeMessage(null);
      setHomeError(null);
      const context = await setDefaultBowl(bowlId);
      if (context?.defaultBowlId === bowlId) {
        setHomeMessage(`${displayBowlName} is now your home bowl.`);
      } else {
        setHomeError("Could not change your home bowl. Please try again.");
      }
    };

    const handleCreateFromPicker = () => {
      setIsPickerOpen(false);
      openCreateBowl();
    };

    const handleCreateBowl = async () => {
      const result = await submitCreateBowl();
      if (result?.ok && result.bowl?.id) navigate(`/bowl/${result.bowl.id}`);
    };

    const isAddBlockedByUndrawnLimit = (bowl.remaining || []).length >= MAX_UNDRAWN_MOVIES_PER_BOWL;
    // A full bowl can still take a claim: adding a starter pack title turns
    // its slip into yours without adding one. The add refuses anything else.
    const isAddBlocked = isAddBlockedByUndrawnLimit && !(bowl.remaining || []).some(isStarterPackMovie);
    const isCurrentUserOwner = Boolean(currentUserId && bowlOwnerId && currentUserId === bowlOwnerId);
    // Slip draws write no personal history, so there is nothing to rate.
    const watchedRatingsKey = useMemo(
      () => (bowlRowsBowlId === bowlId
        ? (bowl.watched || []).map((movie) => movie.drawEventId ?? movie.id).join(",")
        : null),
      [bowl.watched, bowlRowsBowlId, bowlId]
    );
    const { groups: watchedRatings, rate: rateWatchedMovie, isSettled: areWatchedRatingsSettled } = useBowlWatchedRatings(
      isSlipBowl ? null : bowlId,
      watchedRatingsKey
    );
    const [watchedRatingError, setWatchedRatingError] = useState("");
    const isCurrentUserMember = Boolean(currentUserId && memberIds.includes(currentUserId));
    const canCurrentUserDraw = useMemo(() => {
      if (!currentUserId) return false;
      if (isCurrentUserOwner) return true;
      if (!isCurrentUserMember) return false;
      if (drawAccessMode === DRAW_ACCESS_MODE_SELECTED) {
        return drawAllowedUserIds.includes(currentUserId);
      }
      return true;
    }, [currentUserId, isCurrentUserOwner, isCurrentUserMember, drawAccessMode, drawAllowedUserIds]);
    const drawGuardMessage = useMemo(() => {
      if (!isAccessKnown || !currentUserId || canCurrentUserDraw) return null;
      if (drawAccessMode === DRAW_ACCESS_MODE_SELECTED) {
        return "Only selected members can draw in this bowl. Ask the owner to update draw access.";
      }
      return "You do not have permission to draw from this bowl.";
    }, [isAccessKnown, currentUserId, canCurrentUserDraw, drawAccessMode]);
    const myRemainingAdds = useMemo(
      () => (bowl.remaining || []).filter((movie) => movie.added_by === currentUserId),
      [bowl.remaining, currentUserId]
    );
    // The pack's undrawn titles follow the person's own: every draw already
    // counts them in this person's pile, so My Movies says what is true. They
    // belong to nobody until someone claims one (output/designs/starter-packs.md).
    const myMovies = useMemo(
      () => [
        ...myRemainingAdds.map((movie) => ({ ...movie, source: "added" })),
        ...(bowl.remaining || [])
          .filter((movie) => isStarterPackMovie(movie) && !movie.drawn_at)
          .map((movie) => ({ ...movie, source: "pack" })),
      ],
      [myRemainingAdds, bowl.remaining]
    );
    // Lengths for the Length filter's slips. Rows still syncing are not in
    // the draw yet, so they are not on the track either.
    const drawRuntimes = useMemo(
      () => (bowl.remaining || []).filter((movie) => movie?.local_status !== "syncing").map((movie) => movie?.runtime),
      [bowl.remaining]
    );

    const availableDrawGenres = useMemo(() => {
      const genreSet = new Set();
      (bowl.remaining || []).forEach((movie) => {
        if (!Array.isArray(movie?.genres)) return;
        movie.genres.forEach((genre) => {
          const value =
            typeof genre === "string"
              ? genre.trim()
              : genre?.name
                ? String(genre.name).trim()
                : "";
          if (value) genreSet.add(value);
        });
      });
      return Array.from(genreSet).sort((a, b) => a.localeCompare(b));
    }, [bowl.remaining]);
    const selectedDrawGenres = useMemo(() => {
      if (!Array.isArray(selectedGenres)) return availableDrawGenres;
      const available = new Set(availableDrawGenres);
      return selectedGenres.filter((genre) => available.has(genre));
    }, [selectedGenres, availableDrawGenres]);
    // A genre picked earlier stays on offer after its last movie is drawn, so
    // it can still be untapped.
    const drawGenreOptions = useMemo(
      () => [...new Set([...availableDrawGenres, ...(selectedGenres || []), ...skippedGenres])]
        .sort((a, b) => a.localeCompare(b)),
      [availableDrawGenres, selectedGenres, skippedGenres]
    );
    const changeGenreMode = (mode) => {
      if (mode === genreMode) return;
      setGenreMode(mode);
      setSelectedGenres(null);
      setSkippedGenres([]);
    };
    const toggleGenre = (genre) => {
      if (genreMode === GENRE_MODES.only) {
        setSelectedGenres((prev) => {
          const base = Array.isArray(prev) ? prev : [];
          const next = base.includes(genre) ? base.filter((value) => value !== genre) : [...base, genre];
          // Nothing singled out is every genre, not none.
          return next.length > 0 ? next : null;
        });
        return;
      }
      setSkippedGenres((prev) =>
        prev.includes(genre) ? prev.filter((value) => value !== genre) : [...prev, genre]
      );
    };
    const ratingStacks = useRatingStacks(bowl.remaining, filterMetadataFetchers, showDrawFilters && showRatingFilters);
    const tagStorageKey = `${currentUserId || ""}:${bowlId || ""}`;
    const storedExcludedTags = useMemo(
      () => readExcludedTags(currentUserId, bowlId),
      [currentUserId, bowlId]
    );
    const excludedTags = tagChange?.key === tagStorageKey
      ? tagChange.excluded
      : storedExcludedTags;
    const setExcludedTags = (excluded) => {
      setTagChange({ key: tagStorageKey, excluded });
      writeExcludedTags(currentUserId, bowlId, excluded);
    };
    const tagChoices = useMemo(
      () => (isSlipBowl ? getTagChoices(bowl.remaining) : []),
      [isSlipBowl, bowl.remaining]
    );
    const ratingSummary = describeRatings(selectedRatings, includeUnknownRatings);
    const genreSummary = describeGenres(selectedGenres, drawGenreOptions, includeUnknownGenres, skippedGenres);
    const runtimeSummary = describeRuntime(tonightRuntime.minMinutes, tonightRuntime.maxMinutes, includeUnknownRuntime);
    // One filter object for both the pool count and the draw itself, so the
    // number on screen cannot drift from what the draw actually applies.
    const drawFilters = useMemo(
      () => isSlipBowl ? ({
        ...SLIP_DRAW_FILTERS,
        tagFilter: excludedTags.length > 0 ? { excluded: excludedTags } : null,
      }) : ({
        prioritizeByServices: isDrawFilteredByServices,
        prioritizeByServiceRank: useStreamingRank,
        userStreamingServices,
        ratingFilter: {
          allowedRatings: selectedRatings,
          includeUnknown: includeUnknownRatings,
        },
        genreFilter: {
          allowedGenres: selectedDrawGenres,
          excludedGenres: skippedGenres,
          includeUnknown: includeUnknownGenres,
        },
        runtimeFilter: {
          minMinutes: tonightRuntime.minMinutes,
          maxMinutes: tonightRuntime.maxMinutes,
          includeUnknown: includeUnknownRuntime,
        },
      }),
      [
        isSlipBowl,
        excludedTags,
        isDrawFilteredByServices,
        useStreamingRank,
        userStreamingServices,
        selectedRatings,
        includeUnknownRatings,
        selectedDrawGenres,
        skippedGenres,
        includeUnknownGenres,
        tonightRuntime.minMinutes,
        tonightRuntime.maxMinutes,
        includeUnknownRuntime,
      ]
    );
    // Drawing for yourself is your own pool under your own Length: tonight's
    // finish time belongs to the bowl's room, and the sheet hides it there.
    const savedDrawFilters = useMemo(
      () => (drawFilters.runtimeFilter
        ? { ...drawFilters, runtimeFilter: { ...drawFilters.runtimeFilter, minMinutes: runtimeMinMinutes, maxMinutes: runtimeMaxMinutes } }
        : drawFilters),
      [drawFilters, runtimeMinMinutes, runtimeMaxMinutes]
    );
    // Who's in the room tonight. Everything the draw and its readouts count
    // starts from their slips only; the absent keep theirs in the bowl.
    const { awayKeys: storedAwayKeys, getLiveAwayKeys, toggleAway, skipAsk, setSkipAsk } = useWhoIsHere({ bowlId, userId: currentUserId });
    // A one-person bowl has no room to ask about, and someone who cannot draw
    // has no draw to narrow.
    // The account context carries the count, but the bowl's own roster read
    // answers too: a slow or failed context must not make a full room look
    // like a one-person bowl and quietly drop tonight's absences. A count this
    // device only remembers gives way to that read too.
    const roomMemberCount = (isBowlContextRemembered && isAccessKnown && memberIds.length ? null : currentBowlMemberCount)
      ?? (memberIds.length ? new Set([...memberIds, bowlOwnerId].filter(Boolean)).size : null);
    // Tonight's friends (the one-night mix): their movies join the draw while
    // they are here, and they make a room of the bowl's one person.
    const bowlMix = useBowlMix(bowlId, {
      enabled: Boolean(currentUserId) && !isSlipBowl,
      onGuestsChanged: reloadBowl,
    });
    const mixGuestKeys = useMemo(() => bowlMix.guests.map((guest) => mixGuestKey(guest.userId)), [bowlMix.guests]);
    const hasRoomToAsk = canCurrentUserDraw && (roomMemberCount || 0) + mixGuestKeys.length > 1;
    // Friends count in the room's head count while they are here, the way
    // the people sheet lists them.
    const roomPeopleCount = typeof currentBowlMemberCount === "number"
      ? currentBowlMemberCount + mixGuestKeys.length
      : currentBowlMemberCount;
    const asksWhoIsHere = hasRoomToAsk && !skipAsk;
    // Read ahead while the draw asks who's here, so the sheet opens on names
    // rather than placeholders the moment Draw is tapped -- and whenever
    // someone is marked away, to check they are still a member.
    const bowlPeople = useBowlPeople(bowlId, {
      // Your own movie's details can lead to "I watched it", which asks who.
      enabled: showPeople || asksWhoIsHere || (selectedDetailContext === "myAdds" && !isSlipBowl) || (hasRoomToAsk && storedAwayKeys.length > 0),
      includeInvites: isCurrentUserOwner,
      refreshKey: `${peopleOpenings}|${roomMemberCount}`,
    });
    // Someone who has left since being marked away has no seat to be missing
    // from, and the sheet offers no check to bring them back: their slips
    // stay in like any former member's.
    const awayKeys = useMemo(() => {
      if (!hasRoomToAsk || storedAwayKeys.length === 0) return NO_AWAY_KEYS;
      if (bowlPeople.status !== "ready") return storedAwayKeys;
      const roster = new Set(bowlPeople.members.map((member) => `user:${member.userId}`));
      if (bowlOwnerId) roster.add(`user:${bowlOwnerId}`);
      mixGuestKeys.forEach((key) => roster.add(key));
      const kept = storedAwayKeys.filter((key) => roster.has(key));
      return kept.length ? kept : NO_AWAY_KEYS;
    }, [hasRoomToAsk, storedAwayKeys, bowlPeople, bowlOwnerId, mixGuestKeys]);
    const presentRemaining = useMemo(
      () => filterActiveMixMovies(filterPresentMovies(bowl.remaining, awayKeys), bowlMix.guestIds),
      [awayKeys, bowl.remaining, bowlMix.guestIds]
    );
    // With a friend here the draw also skips what someone in the room has seen
    // in the past year. Kept apart from the saved filters: it is the room's.
    const skipSeen = useSkipSeen({
      bowlId,
      userId: canCurrentUserDraw ? currentUserId : null,
      movies: presentRemaining,
      guestIds: bowlMix.guestIds,
      awayKeys,
    });
    const roomDrawFilters = useMemo(
      () => (skipSeen.seenFilter ? { ...drawFilters, seenFilter: skipSeen.seenFilter } : drawFilters),
      [drawFilters, skipSeen.seenFilter]
    );
    const {
      status: drawPoolStatus,
      poolCount: drawPoolCount,
      totalCount: drawPoolTotalCount,
      contributorReach: drawPoolContributorReach,
      streamingMatch: drawPoolStreamingMatch,
      eligibleMovieIds: drawPoolEligibleMovieIds,
      lookupProgress: drawPoolLookupProgress,
      runLookups: runDrawPoolLookups,
    } = useDrawPoolCount(presentRemaining, roomDrawFilters, filterMetadataFetchers);
    const drawPoolLookupCompleted = drawPoolLookupProgress?.completed || 0;
    const drawPoolLookupTotal = drawPoolLookupProgress?.total || 0;
    const drawPoolLookupPercent = drawPoolLookupTotal > 0
      ? Math.min(100, Math.round((drawPoolLookupCompleted / drawPoolLookupTotal) * 100))
      : 0;
    const {
      status: myMovieEligibilityStatus,
      eligibleMovieIds: eligibleMyMovieIds,
      runLookups: runMyMovieEligibilityLookups,
    } = useMyMovieEligibility(bowl.remaining, myMovies, drawFilters, {
      enabled: didApplyDefaultDrawSettings && myMovies.length > 0,
      ...filterMetadataFetchers,
      // Your own cards answer for the saved filters only: dimming the ones
      // someone here has seen would say which.
      sharedEligibleMovieIds: skipSeen.seenFilter ? null : drawPoolEligibleMovieIds,
      isSharedEligibilityPending: drawPoolStatus === DRAW_POOL_STATUS.counting,
    });
    // The strip a movie's sheet was opened from, in the order it was showing
    // (a search narrows it), so the sheet can step to the card beside it.
    const [detailStrip, setDetailStrip] = useState(null);
    // Each open supersedes the last: a step answered late must not land on
    // top of the one after it, nor reopen a sheet that has been closed.
    const detailRequestRef = useRef(0);
    // The neighbours, read ahead so a swipe lands at once. Each is used once
    // and dropped, so stepping back reads a movie fresh, comment and all.
    const detailPrefetchRef = useRef(new Map());
    const loadMyMovieDetail = async (movie) => buildDetailMovie(movie);
    const loadWatchedDetail = async (movie) => {
      // Read beside the details so the dialog opens with the
      // answer rather than growing a row a moment later.
      const [detail, ownWatchEntry] = await Promise.all([
        buildDetailMovie(movie, { includeStreaming: false }),
        fetchOwnDrawWatchEntry(movie?.drawEventId ?? movie?.id),
      ]);
      return { ...detail, ownWatchEntry };
    };
    const detailKey = (kind, movie) => `${kind}:${movie?.id}`;
    const loadStripDetail = (kind, movie) => {
      const key = detailKey(kind, movie);
      const prefetched = detailPrefetchRef.current.get(key);
      detailPrefetchRef.current.delete(key);
      return prefetched || (kind === "watched" ? loadWatchedDetail(movie) : loadMyMovieDetail(movie));
    };
    const prefetchStripDetail = (kind, movie) => {
      if (!movie) return;
      const key = detailKey(kind, movie);
      if (detailPrefetchRef.current.has(key)) return;
      const pending = (kind === "watched" ? loadWatchedDetail(movie) : loadMyMovieDetail(movie)).catch(() => null);
      detailPrefetchRef.current.set(key, pending);
    };
    const openStripDetail = async (kind, movie, movies, { stepping = false } = {}) => {
      // Read ahead for this visit to the sheet only, never for the next one.
      if (!stepping) detailPrefetchRef.current.clear();
      const request = detailRequestRef.current + 1;
      detailRequestRef.current = request;
      setDetailStrip({ kind, movies });
      if (kind === "watched") setWatchedRatingError("");
      let detail = await loadStripDetail(kind, movie);
      // A read-ahead that failed is read again rather than shown empty.
      if (!detail && detailRequestRef.current === request) detail = await loadStripDetail(kind, movie);
      if (detailRequestRef.current !== request) return;
      setSelectedDetailContext(kind === "watched" ? "watched" : movie.source === "pack" ? "pack" : "myAdds");
      // The row as the bowl has it now goes on top of a read-ahead's copy.
      setSelectedDetailMovie({ ...detail, ...movie });
      const index = movies.findIndex((row) => String(row.id) === String(movie.id));
      prefetchStripDetail(kind, movies[index + 1]);
      prefetchStripDetail(kind, movies[index - 1]);
    };
    // However the sheet goes away -- closed, deleted, moved back, removed --
    // nothing still on its way may bring it back.
    const hadDetailMovieRef = useRef(false);
    useEffect(() => {
      if (hadDetailMovieRef.current && !selectedDetailMovie) {
        detailRequestRef.current += 1;
        detailPrefetchRef.current.clear();
      }
      hadDetailMovieRef.current = Boolean(selectedDetailMovie);
    }, [selectedDetailMovie]);
    // The strip keeps its order, but each card is the bowl's current row: a
    // comment, a favorite or a claim made on the way is not undone by
    // stepping back, and a card that has left the bowl is stepped over.
    const liveStripMovies = useMemo(() => {
      if (!detailStrip) return null;
      const live = detailStrip.kind === "watched" ? bowl.watched || [] : myMovies;
      const byId = new Map(live.map((row) => [String(row.id), row]));
      return detailStrip.movies.map((row) => byId.get(String(row.id))).filter(Boolean);
    }, [detailStrip, bowl.watched, myMovies]);
    const detailIndex = liveStripMovies && selectedDetailMovie
      ? liveStripMovies.findIndex((row) => String(row.id) === String(selectedDetailMovie.id))
      : -1;
    const detailPosition = detailIndex >= 0 ? { index: detailIndex, count: liveStripMovies.length } : null;
    const stepStripDetail = (direction) => {
      const next = liveStripMovies?.[detailIndex + direction];
      if (next) openStripDetail(detailStrip.kind, next, liveStripMovies, { stepping: true });
    };
    const selectedOwnedMovie = selectedDetailContext === "myAdds"
      ? myMovies.find((movie) => movie.id === selectedDetailMovie?.id)
      : null;
    const canManageDetailPin = Boolean(
      selectedOwnedMovie && !selectedOwnedMovie.drawn_at &&
      !selectedOwnedMovie.added_by_name && !selectedOwnedMovie.added_via_link_id &&
      selectedOwnedMovie.local_status !== "syncing"
    );
    const detailPinExcluded = canManageDetailPin &&
      myMovieEligibilityStatus === MY_MOVIE_ELIGIBILITY_STATUS.ready &&
      !eligibleMyMovieIds.some((id) => String(id) === String(selectedOwnedMovie.id));
    const detailPinDisabledReason = inBowlWords(bowlKind, !getDrawMethod(drawMethod).honorsPin
      ? getDrawMethod(drawMethod).pinNote
      : detailPinExcluded
        ? "This movie is outside tonight's filters, so favoriting it won't affect this draw. Change the filters to change your favorite."
        : "");
    const hasResolvedPrioritizedPool =
      isDrawFilteredByServices &&
      drawPoolTotalCount > 0 &&
      (drawPoolStatus === DRAW_POOL_STATUS.ready ||
        drawPoolStatus === DRAW_POOL_STATUS.unfiltered);
    // Streaming only says anything when it is narrowing the draw. With priority
    // off it changes nothing, so there is no readout and nothing to scan for.
    const displayedStreamingStatus = hasResolvedPrioritizedPool
      ? STREAMING_MATCH_STATUS.ready
      : STREAMING_MATCH_STATUS.unavailable;
    const displayedStreamingMatch = hasResolvedPrioritizedPool
      ? drawPoolStreamingMatch
      : { matchCount: 0, topService: null, topServiceCount: 0 };
    // "Engaged" means a selection that could narrow the draw exists, whether
    // or not it currently removes anything — the dot marks set state, not
    // effect, so it cannot flicker as the bowl's contents change.
    const isFilterEngaged = useMemo(
      () => isSlipBowl ? excludedTags.length > 0 : (
        isDrawFilteredByServices ||
        selectedRatings.length < MPAA_RATING_OPTIONS.length ||
        !includeUnknownRatings ||
        Array.isArray(selectedGenres) ||
        skippedGenres.length > 0 ||
        !includeUnknownGenres ||
        tonightRuntime.minMinutes > RUNTIME_FILTER_MIN_MINUTES ||
        tonightRuntime.maxMinutes < RUNTIME_FILTER_MAX_MINUTES ||
        !includeUnknownRuntime),
      [
        isSlipBowl,
        excludedTags,
        isDrawFilteredByServices,
        selectedRatings,
        includeUnknownRatings,
        selectedGenres,
        skippedGenres,
        includeUnknownGenres,
        tonightRuntime.minMinutes,
        tonightRuntime.maxMinutes,
        includeUnknownRuntime,
      ]
    );
    const resetDrawFilters = () => {
      setSelectedRatings(MPAA_RATING_OPTIONS);
      setIncludeUnknownRatings(true);
      setSelectedGenres(null);
      setSkippedGenres([]);
      setGenreMode(GENRE_MODES.skip);
      setIncludeUnknownGenres(true);
      setRuntimeMinMinutes(RUNTIME_FILTER_MIN_MINUTES);
      setRuntimeMaxMinutes(RUNTIME_FILTER_MAX_MINUTES);
      finishBy.setEndsAt(null);
      setIncludeUnknownRuntime(true);
      setPrioritizeStreaming(false);
      setUseStreamingRank(true);
    };
    const drawMethodBucketsByContributor = getDrawMethod(drawMethod).bucketsByContributor;

    // A reload after an add or a draw keeps the rows it had, so only the first
    // read of a bowl has nothing worth showing. Asked of useBowl rather than
    // inferred from isLoading: switching bowls keeps the last bowl's rows and
    // its settled isLoading until the new read starts, and those rows are not
    // this bowl's.
    const isFirstLoad = bowlRowsBowlId !== bowlId;
    // What the page shows while it is not settled: this visit's last settled
    // answer, else the one this device remembered from the previous visit.
    const [lastSettledBowlView, setLastSettledBowlView] = useState(null);
    const rememberedBowlViewEntry = useMemo(() => readRememberedReadout(`bowl:${bowlId}`), [bowlId]);
    const heldBowlView = lastSettledBowlView?.bowlId === bowlId
      ? lastSettledBowlView.value
      : getRememberedValueFor(rememberedBowlViewEntry, currentUserId);
    const howWasIt = useHowWasIt({
      enabled: !isSlipBowl && !isFirstLoad,
      userId: currentUserId,
      watched: bowl.watched,
      ratings: watchedRatings,
      ratingsSettled: areWatchedRatingsSettled,
      heldDraw: isFirstLoad && !isSlipBowl ? heldBowlView?.unansweredDraw : null,
    });
    const [howWasItError, setHowWasItError] = useState("");

    // Read only while the sheet is open; the counts reuse the pool the stat
    // line already resolved, so the sheet costs no lookups of its own.
    // On rotation the people sheet lists people in turn order, asked of the
    // pool tonight's draw would use: the filtered pool once it is counted, the
    // whole bowl when nothing narrows it, and no order while a large bowl's
    // count waits on a tap.
    const rotationCandidateIds = useMemo(() => {
      if (drawPoolEligibleMovieIds) return drawPoolEligibleMovieIds;
      if (drawPoolStatus !== DRAW_POOL_STATUS.unfiltered) return null;
      return getDrawablePoolMovies(presentRemaining).map((movie) => movie.id);
    }, [drawPoolEligibleMovieIds, drawPoolStatus, presentRemaining]);
    const rotationQueue = useRotationQueue(bowlId, rotationCandidateIds, {
      enabled: showPeople && drawMethod === "rotation",
      refreshKey: bowl.watched.length,
    });
    // The order is still unknown while the filtered pool is being counted,
    // even though nothing has been asked yet; the sheet waits through both
    // rather than showing the roster in an order it is about to change.
    const isRotationOrderPending = showPeople && drawMethod === "rotation" && (
      rotationQueue.status === "loading" || drawPoolStatus === DRAW_POOL_STATUS.counting
    );
    const rotationTurns = useMemo(
      () => (rotationQueue.status === "ready" ? getRotationTurns(rotationQueue.queue) : null),
      [rotationQueue]
    );
    const bowlPeopleRows = useMemo(
      () => (bowlPeople.status === "ready"
        ? buildBowlPeopleRows({
          members: bowlPeople.members,
          movies: bowl.remaining,
          eligibleMovieIds: drawPoolStatus === DRAW_POOL_STATUS.ready ? drawPoolEligibleMovieIds : null,
          ownerId: bowlOwnerId,
          ownerName: bowlPeople.names[bowlOwnerId] || null,
          names: bowlPeople.names,
          currentUserId,
          mixGuests: bowlMix.guests,
        })
        : []),
      [bowlPeople, bowl.remaining, drawPoolStatus, drawPoolEligibleMovieIds, bowlOwnerId, currentUserId, bowlMix.guests]
    );

    // The faces on "I watched it": the bowl's own people, you first.
    const watchedItPeople = useMemo(
      () => bowlPeopleRows.filter((row) => row.isMember).sort((a, b) => Number(b.isYou) - Number(a.isYou)),
      [bowlPeopleRows]
    );

    const memberRowKeys = useMemo(
      () => bowlPeopleRows.filter((row) => row.isMember || row.isMixGuest).map((row) => row.key),
      [bowlPeopleRows]
    );
    const awayMemberCount = memberRowKeys.length
      ? awayKeys.filter((key) => memberRowKeys.includes(key)).length
      : awayKeys.length;
    const isOnlyMe = isOnlyMeHere(memberRowKeys, awayKeys, currentUserId ? `user:${currentUserId}` : null);
    // Watching alone is a draw for yourself, not the bowl's: it goes on your
    // history only and spends nobody's turn, so it may reach your titles in
    // your other bowls too. Anything bowls have no such draw.
    const drawForMyself = useDrawForMyself({
      userId: currentUserId,
      bowlId,
      enabled: isOnlyMe && !isSlipBowl,
      refreshKey: myRemainingAdds.map((movie) => movie.id).join(","),
    });
    const drawsForMyself = isOnlyMe && !isSlipBowl
      && (myRemainingAdds.length > 0 || drawForMyself.counts.all > 0);
    const isDrawBusy = isDrawing || drawForMyself.isBusy;
    const hasPresentSlips = getDrawablePoolMovies(presentRemaining).length > 0;
    // With someone marked away, whether this is a solo draw depends on the
    // roster, so the draw waits for it rather than spend the bowl's turn on a
    // guess. A failed read retries with the next opening of the sheet.
    const isRoomSettled = awayKeys.length === 0
      || (bowlPeople.status === "ready" && !bowlPeople.isRefreshing);
    const statLineInputs = {
      poolStatus: drawPoolStatus,
      poolCount: drawPoolCount,
      poolTotalCount: drawPoolTotalCount,
      contributorReach: drawPoolContributorReach,
      showContributorReach: drawMethodBucketsByContributor,
      streamingStatus: displayedStreamingStatus,
      streamingMatchCount: displayedStreamingMatch.matchCount,
      streamingTopService: displayedStreamingMatch.topService,
      streamingTopServiceCount: displayedStreamingMatch.topServiceCount,
      isPrioritized: isDrawFilteredByServices,
      useServiceRank: useStreamingRank,
    };
    // Only theaterModeEnabled comes from the device layer. prioritizeStreaming
    // and useStreamingRank are overridable too, but on this screen they are
    // local state that the filter panel saves back to the account -- a device
    // override sitting on top of a control that writes the account would make
    // the panel look broken, and would leak a television's choice into the
    // account the next time somebody saved filters here. A setting can have a
    // device override or an account-writing control on a surface, not both.
    const {
      settings: deviceDrawSettings,
      setOverride: setDeviceDrawSetting,
    } = useDeviceDrawSettings(currentUserId, defaultDrawSettings, WEB_SURFACE_DEFAULTS);
    // A slip has no trailers, so an anything bowl never plays previews.
    const isTheaterModeEnabled = !isSlipBowl && Boolean(deviceDrawSettings.theaterModeEnabled);
    const theaterTrailerCount = clampTheaterTrailerCount(deviceDrawSettings.theaterTrailerCount);
    // Settled means every input the readout depends on has answered: the
    // movies, the saved filters (or the failure to load them, which leaves the
    // defaults in force), the bowl's draw method and access, and the count.
    const isBowlViewSettled =
      !isFirstLoad &&
      !isLoading &&
      isAccessKnown &&
      (didApplyDefaultDrawSettings || Boolean(preferencesLoadError)) &&
      drawPoolStatus !== DRAW_POOL_STATUS.counting &&
      !skipSeen.isPending;
    const previewCount = canCurrentUserDraw && isTheaterModeEnabled ? theaterTrailerCount : 0;
    const settledBowlView = isBowlViewSettled
      ? {
          statLine: describeStatLine(statLineInputs),
          myMovieCount: myMovies.length,
          watchedCount: bowl.watched.length,
          canDraw: canCurrentUserDraw,
          drawMethod,
          previewCount,
          unansweredDraw: howWasIt.unansweredDraw,
        }
      : null;
    const settledBowlViewKey = settledBowlView ? JSON.stringify(settledBowlView) : null;

    if (settledBowlView && (lastSettledBowlView?.bowlId !== bowlId || lastSettledBowlView.key !== settledBowlViewKey)) {
      setLastSettledBowlView({ bowlId, key: settledBowlViewKey, value: settledBowlView });
    }

    useEffect(() => {
      if (!settledBowlViewKey || !currentUserId) return;
      rememberReadout(`bowl:${bowlId}`, currentUserId, JSON.parse(settledBowlViewKey));
    }, [bowlId, currentUserId, settledBowlViewKey]);

    // An empty bowl you own is about to offer a starter pack, and the account's
    // bowl list already says it is one, so the offer's place is kept from the
    // start instead of opening under the buttons once two more reads are in.
    const expectsStarterPackOffer =
      (isFirstLoad || !isAccessKnown) &&
      !isSlipBowl &&
      accountBowl?.role === "Owner" &&
      accountBowl.remainingCount === 0;

    // Counts under the section titles follow the same rule on a first load:
    // the number from last time, or nothing, but never a zero that is only
    // "not loaded yet".
    const myMovieCount = isFirstLoad ? heldBowlView?.myMovieCount : myMovies.length;
    const showsMyMovies = isFirstLoad ? (heldBowlView?.myMovieCount ?? 1) > 0 : myMovies.length > 0;
    // The cards come in once, already in their final order. Shown before the
    // filter check answered, they re-sorted under the reader's eyes -- eligible
    // titles first, the rest dimmed -- with a status line opening above them
    // and closing again. Only the first time: a later filter change is someone
    // at work, and watching the strip respond is the point.
    const [myMoviesShownBowlId, setMyMoviesShownBowlId] = useState(null);
    const isMyMoviesSettled =
      !isFirstLoad &&
      (didApplyDefaultDrawSettings || Boolean(preferencesLoadError)) &&
      myMovieEligibilityStatus !== MY_MOVIE_ELIGIBILITY_STATUS.checking;
    if (isMyMoviesSettled && myMoviesShownBowlId !== bowlId) setMyMoviesShownBowlId(bowlId);
    const isHoldingMyMovies = myMoviesShownBowlId !== bowlId && !isMyMoviesSettled;
    // Optimistic until the access read answers: most people in a bowl can
    // draw, and the toggle arriving late pushed everything under it down.
    const showsTheaterToggle = isAccessKnown ? canCurrentUserDraw : heldBowlView?.canDraw ?? true;
    const [trailerQueue, setTrailerQueue] = useState([]);
    const [isTheaterPlaying, setIsTheaterPlaying] = useState(false);
    // The queue resolves through several lookups after the reveal is already
    // up, so it can land after that reveal has been dismissed. Each start takes
    // a number and closing the reveal takes another; a lookup that comes back
    // holding a stale number belongs to a draw nobody is looking at any more.
    const theaterRequestRef = useRef(0);

    // The mark can change on the drawn movie's own sheet, after its providers
    // were fetched.
    const drawnMovieProviders = useLiveOwnedProviders(
      drawnMovie?.tmdb_id ?? drawnMovie?.id,
      drawnMovie?.streamingProviders
    );
    const { place: drawnMovieCopyPlace } = useOwnedMovie(drawnMovie?.tmdb_id ?? drawnMovie?.id);
    const drawnMovieMatchingProviders = useMemo(
      () => (drawnMovie ? matchUserServices(drawnMovieProviders, userStreamingServices) : []),
      [drawnMovie, drawnMovieProviders, userStreamingServices]
    );
    const preferredWebLaunchCandidate = useMemo(() => {
      if (!drawnMovie) return null;
      if (drawnMovieMatchingProviders.length === 0) return null;

      return resolvePreferredLaunchTarget({
        providerLinks,
        userServices: userStreamingServices,
        movieProviders: drawnMovieProviders,
        title: drawnMovie.title || "",
        copyPlace: drawnMovieCopyPlace,
      });
    }, [
      drawnMovie,
      drawnMovieProviders,
      drawnMovieMatchingProviders,
      drawnMovieCopyPlace,
      userStreamingServices,
      providerLinks,
    ]);

    const drawnMovieRentCandidate = useMemo(() => {
      if (!drawnMovie) return null;
      return resolveRentTarget({
        providerLinks,
        rentFrom: defaultDrawSettings.rentFrom,
        watchUrl: drawnMovie.streamingWatchUrl,
        canRent: (drawnMovie.streamingAvailability?.rent || []).length > 0,
        userServices: userStreamingServices,
        movieProviders: drawnMovieProviders,
        availabilityStatus: drawnMovie.streamingProviderStatus,
      });
    }, [drawnMovie, drawnMovieProviders, userStreamingServices, providerLinks, defaultDrawSettings.rentFrom]);

    useEffect(() => {
      if (didApplyDefaultDrawSettings || isLoadingUserPreferences || preferencesLoadError) return;

      const defaults = defaultDrawSettings || DEFAULT_DRAW_SETTINGS;
      setPrioritizeStreaming(Boolean(defaults.prioritizeStreaming));
      setUseStreamingRank(Boolean(defaults.useStreamingRank));
      setSelectedRatings(defaults.selectedRatings || MPAA_RATING_OPTIONS);
      setIncludeUnknownRatings(Boolean(defaults.includeUnknownRatings));
      setSelectedGenres(defaults.selectedGenres ?? null);
      setSkippedGenres(Array.isArray(defaults.selectedGenres) ? [] : defaults.skippedGenres || []);
      setGenreMode(Array.isArray(defaults.selectedGenres) ? GENRE_MODES.only : GENRE_MODES.skip);
      setIncludeUnknownGenres(Boolean(defaults.includeUnknownGenres));
      setRuntimeMinMinutes(defaults.runtimeMinMinutes ?? DEFAULT_DRAW_SETTINGS.runtimeMinMinutes);
      setRuntimeMaxMinutes(defaults.runtimeMaxMinutes ?? DEFAULT_DRAW_SETTINGS.runtimeMaxMinutes);
      setIncludeUnknownRuntime(Boolean(defaults.includeUnknownRuntime));
      setDidApplyDefaultDrawSettings(true);
    }, [defaultDrawSettings, didApplyDefaultDrawSettings, isLoadingUserPreferences, preferencesLoadError]);

    useEffect(() => {
      let cancelled = false;

      const isMissingDrawAccessColumn = (error) =>
        String(error?.message || "").toLowerCase().includes("draw_access_mode");
      const isMissingDrawMethodColumn = (error) =>
        String(error?.message || "").toLowerCase().includes("draw_method");
      const isMissingDrawPermissionsTable = (error) => {
        const text = String(error?.message || "").toLowerCase();
        return text.includes("bowl_draw_permissions") && text.includes("does not exist");
      };

      const abandonBowl = (userId) => {
        if (cancelled) return;
        notifyBowlChange({ userId, bowlId });
        navigate("/bowls", { replace: true });
      };
      const failAccessRead = () => {
        if (!cancelled) setAccessError("Could not load this bowl. Please try again.");
      };

      const loadBowlName = async () => {
        if (!bowlId) return;
        if (!cancelled) setAccessError(null);

        const { data: authData, error: authError } = await supabase.auth.getSession();
        const userId = authData?.session?.user?.id;
        if (authError) { failAccessRead(); return; }
        if (!userId) {
          abandonBowl(userId);
          return;
        }
        if (!cancelled) setCurrentUserId(userId);

        // Every read below needs only the bowl id and the user, so they are
        // sent together rather than each waiting on the last. The access
        // decision is still made in the original order from their results; a
        // non-member's roster and permission reads come back empty under RLS
        // and are never looked at.
        const membershipRequest = startRead(supabase
          .from("bowl_members")
          .select("user_id")
          .eq("bowl_id", bowlId)
          .eq("user_id", userId)
          .maybeSingle());
        const membersRequest = startRead(supabase
          .from("bowl_members")
          .select("user_id")
          .eq("bowl_id", bowlId));
        const drawPermissionsRequest = startRead(supabase
          .from("bowl_draw_permissions")
          .select("user_id")
          .eq("bowl_id", bowlId));

        // Frontend can reach users before the migration is applied, so each
        // optional column is dropped one at a time. Falling back past
        // draw_access_mode for a missing draw_method would quietly widen who
        // the screen thinks can draw.
        let { data, error } = await supabase
          .from("bowls")
          .select("name, owner_id, draw_access_mode, draw_method, starter_pack, kind, emoji")
          .eq("id", bowlId)
          .single();

        if (error && isMissingDrawMethodColumn(error)) {
          const fallback = await supabase
            .from("bowls")
            .select("name, owner_id, draw_access_mode")
            .eq("id", bowlId)
            .single();
          data = fallback.data;
          error = fallback.error;
        }

        if (error && isMissingDrawAccessColumn(error)) {
          const fallback = await supabase
            .from("bowls")
            .select("name, owner_id")
            .eq("id", bowlId)
            .single();
          data = fallback.data;
          error = fallback.error;
        }

        if (cancelled) return;
        if (error && error.code !== "PGRST116") { failAccessRead(); return; }
        if (!data) {
          abandonBowl(userId);
          return;
        }

        const isOwner = data.owner_id === userId;
        if (!isOwner) {
          const { data: memberRow, error: memberError } = await membershipRequest;

          if (memberError) { failAccessRead(); return; }
          if (!memberRow) {
            abandonBowl(userId);
            return;
          }
        }

        const { data: memberRows, error: membersError } = await membersRequest;

        if (membersError) {
          if (!cancelled) {
            setMemberIds([]);
          }
        } else if (!cancelled) {
          setMemberIds((memberRows || []).map((row) => row.user_id).filter(Boolean));
        }

        const { data: drawPermissionRows, error: drawPermissionsError } = await drawPermissionsRequest;

        if (drawPermissionsError) {
          if (!isMissingDrawPermissionsTable(drawPermissionsError)) {
            console.error("[BowlDashboard] Failed to load draw permissions", drawPermissionsError);
          }
          if (!cancelled) setDrawAllowedUserIds([]);
        } else if (!cancelled) {
          setDrawAllowedUserIds((drawPermissionRows || []).map((row) => row.user_id).filter(Boolean));
        }

        setAccessLoadedBowlId(bowlId);
        setBowlName(data?.name || "");
        setBowlOwnerId(data?.owner_id || null);
        setDrawAccessMode(
          data?.draw_access_mode === DRAW_ACCESS_MODE_SELECTED
            ? DRAW_ACCESS_MODE_SELECTED
            : DRAW_ACCESS_MODE_ALL
        );
        setDrawMethod(normalizeDrawMethod(data?.draw_method));
        setInstalledStarterPack(data?.starter_pack || null);
        setLoadedBowlKind({ bowlId, kind: normalizeBowlKind(data?.kind), emoji: data?.emoji ?? null });
      };

      loadBowlName();

      return () => {
        cancelled = true;
      };
    }, [bowlId, navigate, accessAttempt]);

    // The details modal is the only way in now, and it closes on success because
    // the thing it was describing is gone.
    const [confirm, confirmDialogProps] = useConfirm();
    const confirmAndDeleteMovie = async (movie) => {
      setMyMoviesErrorMessage(null);
      // The movie being deleted stays on screen: a step still on its way
      // must not slide another one under the question.
      detailRequestRef.current += 1;
      // A title claimed from the pack still installed here goes back to it
      // rather than leaving the bowl, so the question has to say so.
      const returnsToPack = Boolean(movie.claimed_from_starter_pack)
        && movie.claimed_from_starter_pack === installedStarterPack;
      const hasPoster = !isSlipBowl && Boolean(movie.poster_path);
      const shouldDelete = await confirm({
        title: returnsToPack
          ? `Back to the ${movie.claimed_from_starter_pack_name} pack?`
          : `Remove ${movie.title}?`,
        body: returnsToPack ? "Anyone can claim it again." : null,
        media: hasPoster ? (
          <img src={getPosterUrl(movie)} alt="" className="h-[4.5rem] w-12 rounded-lg object-cover" />
        ) : null,
        keepLabel: "Keep",
        confirmLabel: returnsToPack ? "Put back" : "Remove",
      });
      if (!shouldDelete) return;
      const deleted = await handleDeleteMovie(movie.id);
      if (deleted) {
        setSelectedDetailMovie((current) => (current?.id === movie.id ? null : current));
        return;
      }
      setMyMoviesErrorMessage(`Could not delete this ${kindWords.one}. Please try again.`);
    };

    const markWatched = async (choices) => {
      const movie = selectedDetailMovie;
      // As with a removal, a step still on its way must not land under this.
      detailRequestRef.current += 1;
      const result = await handleMarkWatched(movie.id, choices);
      if (result.ok) {
        setMarkingWatchedId(null);
        setSelectedDetailMovie(null);
        setSelectedDetailContext(null);
        setWatchedNotice({ bowlId, title: movie.title, entryId: result.entry.id });
      }
      return result;
    };
    const undoWatched = async () => {
      const notice = watchedNotice;
      setWatchedNotice({ ...notice, isUndoing: true, error: "" });
      const result = await handleUndoWatched(notice.entryId);
      const skipped = result.ok ? describeSkippedRestores(result.skipped) : "";
      setWatchedNotice((current) => {
        if (current?.entryId !== notice.entryId) return current;
        if (!result.ok) return { ...notice, isUndoing: false, error: result.message };
        return skipped ? { ...notice, entryId: null, isUndoing: false, error: skipped } : null;
      });
    };

    // The pack's face on its cards. The photos are dressing, asked for once a
    // session and only when a pack card is showing; without them the mark is a
    // silhouette.
    const hasPackMovies = myMovies.some((movie) => movie.source === "pack");
    const [packPeople, setPackPeople] = useState({});
    useEffect(() => {
      if (!hasPackMovies) return undefined;
      let cancelled = false;
      fetchStarterPackPeople().then((people) => {
        if (!cancelled) setPackPeople(people || {});
      });
      return () => {
        cancelled = true;
      };
    }, [hasPackMovies]);

    // Claim makes the same claim an add of this title does, with no comment.
    // The details stay open and become the person's own title, so a comment
    // can follow the usual way.
    // The answer can land after the details have moved on to another title,
    // so it is applied only to the title it was for; the claim itself still
    // reaches My Movies through the bowl's own update.
    const [claimingPackMovieIds, setClaimingPackMovieIds] = useState(() => new Set());
    const [claimError, setClaimError] = useState(null);
    const selectedDetailMovieIdRef = useRef(null);
    useEffect(() => {
      selectedDetailMovieIdRef.current = selectedDetailMovie?.id ?? null;
    }, [selectedDetailMovie?.id]);
    const claimPackMovie = async (movie) => {
      setClaimError(null);
      setClaimingPackMovieIds((current) => new Set(current).add(movie.id));
      const result = await handleAddMovie({
        tmdb_id: movie.tmdb_id,
        title: movie.title,
        poster_path: movie.poster_path,
        release_date: movie.release_date,
        note: null,
      });
      setClaimingPackMovieIds((current) => {
        const next = new Set(current);
        next.delete(movie.id);
        return next;
      });
      if (selectedDetailMovieIdRef.current !== movie.id) return;
      if (result?.ok && result.movie?.id === movie.id) {
        setSelectedDetailContext("myAdds");
        setSelectedDetailMovie((current) => (current?.id === movie.id ? { ...current, ...result.movie } : current));
        return;
      }
      setClaimError({ movieId: movie.id, message: result?.message || "Could not claim this movie. Please try again." });
    };

    // `includeStreaming` is off for the watched detail, which no longer shows
    // where to watch — a title already seen needs no availability lookup.
    const buildDetailMovie = async (movie, { includeStreaming = true } = {}) => {
      const tmdbId = Number(movie?.tmdb_id ?? movie?.id);
      const shouldFetchTmdbDetails = Number.isInteger(tmdbId) && tmdbId > 0;

      if (!shouldFetchTmdbDetails) {
        return {
          ...movie,
          streamingProviders: movie.streamingProviders || [],
          streamingProviderLogos: movie.streamingProviderLogos || {},
          streamingAvailability: movie.streamingAvailability || {},
          streamingWatchUrl: movie.streamingWatchUrl || null,
          streamingProviderStatus: movie.streamingProviderStatus || "unavailable",
          streamingRegion: movie.streamingRegion || "US",
          streamingFetchedAt: movie.streamingFetchedAt || null,
        };
      }

      const emptyProviderData = {
        providers: [],
        providerLogos: {},
        availability: {},
        watchUrl: null,
        status: "unavailable",
        region: "US",
        fetchedAt: null,
      };
      const loadProviders = () =>
        filterMetadataFetchers?.fetchProviders
          ? filterMetadataFetchers.fetchProviders(tmdbId)
          : fetchStreamingProviders(tmdbId, { region: "US" });

      const [detailsResult, providersResult] = await Promise.allSettled([
        getTmdbMovieDetails(tmdbId),
        includeStreaming ? loadProviders() : Promise.resolve(emptyProviderData),
      ]);

      if (detailsResult.status === "rejected") {
        console.error("[BowlDashboard] Failed to load TMDB detail enrichment", detailsResult.reason);
      }
      if (providersResult.status === "rejected") {
        console.error("[BowlDashboard] Failed to load streaming provider enrichment", providersResult.reason);
      }

      const details = detailsResult.status === "fulfilled" ? detailsResult.value : null;
      const providerData =
        providersResult.status === "fulfilled" ? providersResult.value : emptyProviderData;

      return {
        ...(details || {}),
        ...movie,
        drawEventId: movie?.drawEventId ?? movie?.id ?? null,
        bowlMovieId: movie?.bowlMovieId ?? null,
        streamingProviders: providerData.providers || [],
        streamingProviderLogos: providerData.providerLogos || {},
        streamingAvailability: providerData.availability || {},
        streamingWatchUrl: providerData.watchUrl || null,
        streamingProviderStatus: providerData.status || "ready",
        streamingRegion: providerData.region || "US",
        streamingFetchedAt: providerData.fetchedAt || null,
      };
    };

    // Resolved after the pick rather than before it, so nothing here can touch
    // what was drawn. A failure anywhere costs the previews and leaves the
    // reveal exactly as an ordinary draw would.
    // Previews come from the pool the draw ran on: the bowl's, or for a draw
    // for yourself your own titles, one per movie however many bowls hold it.
    const startTheater = async (drawn, {
      movies = bowl.remaining,
      drawOptions = {
        prioritizeByServices: prioritizeStreaming,
        prioritizeByServiceRank: useStreamingRank,
        userStreamingServices,
        ...drawFilters,
      },
      buildPool = (eligibleMovieIds) => ({ movies, eligibleMovieIds }),
    } = {}) => {
      const requestId = ++theaterRequestRef.current;
      try {
        const eligibleMovieIds = await resolveEligiblePreviewIds({
          movies,
          drawOptions,
          fetchers: filterMetadataFetchers,
        });
        const previewPool = buildPool(eligibleMovieIds);
        const queue = await buildTrailerQueue({
          movies: previewPool.movies,
          eligibleMovieIds: previewPool.eligibleMovieIds,
          excludeMovieId: drawn.id,
          count: theaterTrailerCount,
          recentTrailers: readRecentTrailers(),
          fetchTrailer: fetchMovieTrailer,
        });
        if (queue.length === 0 || requestId !== theaterRequestRef.current) return;

        // Recorded up front, including on an early exit: a few previews nobody
        // watched to the end are still previews this device has just shown.
        rememberTrailers(queue);
        setTrailerQueue(queue);
        setIsTheaterPlaying(true);
      } catch (error) {
        console.error("[BowlDashboard] Failed to start the pre-roll", error);
      }
    };

    const endTheater = () => {
      setIsTheaterPlaying(false);
      setTrailerQueue([]);
    };

    // A desktop tab can follow the feature card to the provider's title page:
    // a timer may navigate the tab even though it may not open a new one, and
    // the browser's Back comes home. A phone cannot hand that navigation to the
    // installed app, so it keeps the button. The candidate is already null
    // unless the reveal would offer the link at all.
    const autoStartCandidate =
      getAutoStartMode({
        surface: getAutoStartSurface({
          userAgent: window.navigator?.userAgent,
          hasFinePointer: Boolean(window.matchMedia?.("(pointer: fine)")?.matches),
        }),
        launchCandidate: preferredWebLaunchCandidate,
      }) === "navigate"
        ? preferredWebLaunchCandidate
        : null;

    const completeTheater = () => {
      // Previews left running in a background tab must not pull it out from
      // under someone working elsewhere.
      if (!autoStartCandidate || document.visibilityState === "hidden") {
        endTheater();
        return;
      }
      // The feature card stays up until the provider's page replaces it.
      // Tearing the overlay down first flashed the reveal for as long as that
      // page took to arrive. Escape and Exit still work if it never does, and
      // a Back that restores this page from the bfcache lands on the reveal
      // rather than on a card with nothing left to count down.
      window.addEventListener("pageshow", endTheater, { once: true });
      window.location.assign(autoStartCandidate.url);
    };

    const closeReveal = () => {
      theaterRequestRef.current += 1;
      endTheater();
      setDrawnMovie(null);
      drawForMyself.dismissResult();
    };

    // Your own draw plays its crowd and pluck over this page and opens the
    // movie here. It changes no bowl unless the account removes its copies.
    const revealDrawForMyself = async (action) => {
      const result = await action({
        originRect: drawBowlRef.current?.getBoundingClientRect?.() || null,
        // The watch links are looked up once the movie is on screen, against
        // the bowl that holds it, which may not be this one.
        prepareMovie: (movie) => buildDetailMovie(movie),
      });
      if (!result) return;
      setDrawnMovie({ ...result.movie, isDrawForMyself: true });
      // Automatic removal can take your copy out of this bowl as well.
      if ((result.movie.removedCopies || []).length > 0) reloadBowl();
      if (isTheaterModeEnabled) {
        startTheater(result.movie, {
          movies: result.pool,
          drawOptions: savedDrawFilters,
          buildPool: (eligibleMovieIds) => buildSoloPreviewPool(result.pool, { eligibleMovieIds, excludeMovie: result.movie }),
        });
      }
    };
    const runDrawForMyself = () => {
      // A save that failed holds its pick: drawing again finishes that draw
      // rather than starting another, which could record two.
      if (drawForMyself.canRetrySave) return revealDrawForMyself((options) => drawForMyself.retry(options));
      if (drawForMyself.isLoading || drawForMyself.scopedRows.length === 0) return Promise.resolve();
      return revealDrawForMyself((options) => drawForMyself.run(
        widenGenreFilterToPool(savedDrawFilters, selectedGenres, drawForMyself.scopedRows),
        options
      ));
    };
    const retryDrawForMyself = () => {
      if (!drawForMyself.canRetrySave || isDrawBusy) return;
      void revealDrawForMyself((options) => drawForMyself.retry(options));
    };

    // Fired by a completed hold on the draw button, or by the keyboard path's
    // confirm dialog — both arrive here with intent already established.
    const runDraw = async () => {
      if (isDrawBusy || isFirstLoad || !canCurrentUserDraw) return;
      // Read again at the moment of the draw: a page left open all week must
      // not carry an absence past its evening, neither into the bowl's draw nor
      // into taking a full room for someone watching alone.
      const liveAwayKeys = getLiveAwayKeys();
      const drawAwayKeys = awayKeys.filter((key) => liveAwayKeys.includes(key));
      if (drawAwayKeys.length > 0 && !isRoomSettled) return;
      setShowDrawConfirm(false);
      // Every way in -- the sheet, the hold, the keyboard's confirm -- lands
      // here, so watching alone draws for yourself however it was started.
      if (drawsForMyself && isOnlyMeHere(memberRowKeys, drawAwayKeys, `user:${currentUserId}`)) {
        await runDrawForMyself();
        return;
      }
      if (bowl.remaining.length === 0) return;
      const startedAt = Date.now();
      const reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
      const run = {
        startedAt,
        methodId: normalizeDrawMethod(drawMethod),
        reducedMotion,
        originRect: drawBowlRef.current?.getBoundingClientRect?.() || null,
        preview: null,
        previewAt: null,
        reveal: null,
        resultAt: null,
        title: "",
      };
      revealRunRef.current = run;
      const updateRun = (patch) => {
        if (revealRunRef.current?.startedAt !== startedAt) return;
        revealRunRef.current = { ...revealRunRef.current, ...patch };
        setRevealRun(revealRunRef.current);
      };
      setRevealRun(run);
      setRevealPhase("gather");
      setIsDrawing(true);

      try {
        const minAnimationDelay = new Promise((resolve) => setTimeout(resolve, DRAW_REVEAL_FALLBACK_OPEN_MS));
        const drawPromise = handleDraw({
          awayKeys: drawAwayKeys,
          mixGuestIds: bowlMix.guestIds,
          prioritizeByServices: prioritizeStreaming,
          prioritizeByServiceRank: useStreamingRank,
          userStreamingServices,
          ...drawFilters,
          fetchSkippedIds: skipSeen.getDrawCheck(),
          // The pool is known before the draw is sent, so the reveal can rise
          // and sort it while the request is in flight.
          onPoolResolved: (pool) => updateRun({
            preview: getDrawRevealPreview({ drawMethod: run.methodId, pool }),
            previewAt: Date.now() - startedAt,
          }),
        }).then(async (result) => {
          if (!result) {
            startProviderLookup(result);
            return result;
          }
          const { drawReveal: reveal = null, ...movie } = result;
          startProviderLookup(movie);
          // Every other screen open on the bowl -- the television above all --
          // plays the same draw. It is sent with the pool the stage sorted, so
          // the replay there starts from the same piles.
          announceDraw(buildLiveDraw({
            bowlMovieId: movie.id,
            title: movie.title,
            methodId: run.methodId,
            preview: revealRunRef.current?.preview || null,
            reveal,
            // A blank name is a choice, so this is the label every shared
            // surface already gives that person, never nothing at all.
            drawnBy: getProfileDisplayName({ display_name: displayName }, currentUserId),
          }), bowlId);
          // The reveal replays the draw that just happened, and the movie opens
          // when its schedule says the show is over -- never before, and never
          // left waiting after.
          const resultAt = Date.now() - startedAt;
          updateRun({ reveal, resultAt, title: movie.title || "" });
          const { preview, previewAt } = revealRunRef.current || run;
          const { openAt } = getDrawRevealTimeline({ preview, previewAt, reveal, resultAt, reducedMotion });
          const wait = (openAt ?? 0) - (Date.now() - startedAt);
          if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
          return movie;
        });

        const [movie] = await Promise.all([drawPromise, minAnimationDelay]);
        if (movie) {
          const detailMovie = await buildDetailMovie(movie);
          setDrawnMovie(detailMovie);
          // Armed on this device, so no confirmation: the Previews first
          // switch under the draw button already answered that question. The reveal is set
          // first and the previews play over it, which is the order the
          // television runs and the order a cinema runs.
          if (isTheaterModeEnabled) startTheater(detailMovie);
        }
      } finally {
        setIsDrawing(false);
        revealRunRef.current = null;
        setRevealRun(null);
      }
    };

    // A draw made on another screen open on this bowl. It plays only here and
    // now if nothing else is on screen, and it is a replay: the bowl is read
    // again first, and nothing opens that the read does not show was drawn.
    const playedAnnouncementsRef = useRef(new Set());
    const playAnnouncedDraw = async (draw) => {
      // Anything open over the bowl counts: a reveal on top of a sheet would
      // leave that sheet mounted underneath with whatever state it had.
      const busy = isDrawBusy
        || Boolean(document.querySelector(".recap-overlay"))
        || Boolean(drawnMovie)
        || Boolean(selectedDetailMovie)
        || showDrawConfirm
        || showDrawFilters
        || showPeople
        || showMethodInfo
        || isPickerOpen
        || isCreateBowlOpen
        || Boolean(pendingReaddMovie)
        || Boolean(pendingRemoveWatchedMovie)
        || Boolean(bowlAdd?.open)
        || holdState === "holding"
        || !isAccessKnown
        || Boolean(accessError);
      if (busy) {
        reloadBowl();
        return;
      }
      const startedAt = Date.now();
      const run = {
        startedAt,
        methodId: normalizeDrawMethod(draw.reveal?.methodId || draw.methodId || drawMethod),
        reducedMotion: Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches),
        originRect: drawBowlRef.current?.getBoundingClientRect?.() || null,
        preview: draw.preview,
        previewAt: draw.preview ? 0 : null,
        reveal: null,
        resultAt: null,
        title: "",
        drawnBy: draw.drawnBy,
        announced: true,
      };
      revealRunRef.current = run;
      setRevealRun(run);
      setRevealPhase("gather");
      setIsDrawing(true);

      try {
        const [loaded] = await Promise.all([
          reloadBowl(),
          new Promise((resolve) => setTimeout(resolve, DRAW_REVEAL_FALLBACK_OPEN_MS)),
        ]);
        const movie = findAnnouncedDraw(loaded?.watched, draw.bowlMovieId, { played: playedAnnouncementsRef.current });
        if (!movie || revealRunRef.current?.startedAt !== startedAt) return;
        const reveal = verifyAnnouncedReveal(draw.reveal, movie);
        const resultAt = Date.now() - startedAt;
        revealRunRef.current = { ...revealRunRef.current, reveal, resultAt, title: movie.title || "" };
        setRevealRun(revealRunRef.current);
        const { openAt } = getDrawRevealTimeline({
          preview: run.preview,
          previewAt: run.previewAt,
          reveal,
          resultAt,
          reducedMotion: run.reducedMotion,
        });
        const wait = (openAt ?? 0) - (Date.now() - startedAt);
        if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
        if (revealRunRef.current?.startedAt !== startedAt) return;
        const detailMovie = await buildDetailMovie(movie);
        if (revealRunRef.current?.startedAt !== startedAt) return;
        setDrawnMovie(detailMovie);
      } finally {
        if (revealRunRef.current?.startedAt === startedAt) {
          setIsDrawing(false);
          revealRunRef.current = null;
          setRevealRun(null);
        }
      }
    };

    // Moving to another bowl abandons an announced replay; the route reuses
    // this screen, so without this the old bowl's movie would open on the new.
    useEffect(() => () => {
      if (!revealRunRef.current?.announced) return;
      revealRunRef.current = null;
      setRevealRun(null);
      setIsDrawing(false);
    }, [bowlId]);

    // A phone puts a backgrounded browser to sleep and its live channel with
    // it, so a draw made meanwhile never arrives. Coming back reads the bowl
    // again: the draw shows in the watched list rather than replaying, and a
    // draw this screen is running is left to land on its own.
    const isDrawingRef = useRef(isDrawBusy);
    isDrawingRef.current = isDrawBusy;
    useEffect(() => {
      const refreshOnReturn = () => {
        if (document.visibilityState === "hidden" || isDrawingRef.current) return;
        reloadBowl();
      };
      document.addEventListener("visibilitychange", refreshOnReturn);
      return () => document.removeEventListener("visibilitychange", refreshOnReturn);
    }, [reloadBowl]);

    const { televisionPresent, announceDraw } = useBowlLiveDraw({
      bowlId,
      surface: "web",
      onDraw: playAnnouncedDraw,
    });
    // Which of its two labels the button will settle on, before the access read
    // has said whether this person draws here. Only the word: the button stays
    // disabled until everything behind it has answered.
    const showsTapToDraw = isAccessKnown
      ? asksWhoIsHere
      : !skipAsk && (heldBowlView?.canDraw ?? true) && (roomMemberCount || 0) > 1;
    const drawButtonLabel = asksWhoIsHere
      ? `Draw movie from bowl. Choose who's here first.${televisionPresent ? " It will play on the TV too." : ""}`
      : televisionPresent
        ? "Draw movie from bowl. Press and hold to draw. It will play on the TV too."
        : undefined;

    if (accessError) return <div className="page-container py-8"><div className="status-error" role="alert">
      {accessError}
      <button className="btn btn-secondary ml-3" onClick={() => setAccessAttempt((attempt) => attempt + 1)}>Retry</button>
      <Link className="btn btn-ghost ml-2" to="/bowls">Browse bowls</Link>
    </div></div>;

return (
    <BowlKindProvider value={bowlKind} emoji={bowlEmoji}>
    <div className="bowl-dashboard page-container overflow-hidden pb-12 pt-5 sm:pt-7">
        <header className="mb-5 flex min-w-0 items-center gap-1">
                {/* As wide as the two buttons, so the name sits over the bowl;
                    a name too long for that takes this space before it is cut. */}
                <span aria-hidden="true" className="min-w-0 flex-[1_1000000_88px]" />
                <div className="min-w-0 flex-initial">
                  <h1 className="min-w-0">
                    <button
                      type="button"
                      ref={pickerTriggerRef}
                      onClick={() => setIsPickerOpen((prev) => !prev)}
                      aria-haspopup="dialog"
                      aria-expanded={isPickerOpen}
                      aria-label={`Switch bowl. Current bowl: ${displayBowlName}`}
                      className="mx-auto flex min-h-11 max-w-full items-center gap-2 rounded-xl px-2 text-2xl font-semibold tracking-tight text-slate-50 hover:bg-slate-800/60 aria-expanded:bg-slate-800 sm:text-3xl"
                    >
                      {/* The same small house My Bowls rows carry. It sits inside a
                          labelled button, so it is spoken by the line after
                          the heading instead. */}
                      {isCurrentBowlHome && <HomeGlyph className="h-4 w-4 shrink-0 text-slate-400" />}
                      <span className="min-w-0 truncate">{displayBowlName}</span>
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        className={`h-4 w-4 shrink-0 motion-safe:transition-transform ${isPickerOpen ? "rotate-180 text-rose-300" : ""}`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </button>
                  </h1>
                  {isCurrentBowlHome && <p className="sr-only">Home bowl</p>}
                </div>
                <div className="flex flex-[1_0_88px] items-center justify-end gap-2">
                  {(!isSlipBowl || tagChoices.length > 1 || isFilterEngaged) && <button
                    id="bowl-filters"
                    type="button"
                    onClick={() => setShowDrawFilters((prev) => !prev)}
                    className={`icon-btn icon-btn-quiet relative ${showDrawFilters ? "text-rose-300" : ""}`}
                    aria-label={showDrawFilters ? "Hide filters" : "Filters"}
                    title={showDrawFilters ? "Hide filters" : "Filters"}
                    aria-haspopup="dialog"
                    aria-expanded={showDrawFilters}
                    data-filter-active={isFilterEngaged ? "true" : undefined}
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M4 6h16" />
                      <path d="M7 12h10" />
                      <path d="M10 18h4" />
                    </svg>
                    {isFilterEngaged && (
                      <span
                        aria-hidden="true"
                        className="absolute right-1 top-1 h-2 w-2 rounded-full border border-slate-950 bg-rose-500"
                      />
                    )}
                  </button>}
                  {/* Inviting lives in the people sheet, behind the count under
                      the bowl, beside the people it adds to. */}
                  <button onClick={() => navigate(`/bowl/${bowlId}/settings`)} className="icon-btn icon-btn-quiet" aria-label="Bowl settings"><GearGlyph /></button>
                </div>
            </header>

            {isLoading && (
              <p className="sr-only" role="status">Loading bowl…</p>
            )}
            {!isFirstLoad && !isLoading && errorMessage && (
              <div className="status-error mb-3">{inBowlWords(bowlKind, errorMessage)}</div>
            )}
            {/* A draw for yourself that could not be saved holds its pick, so
                Retry finishes that draw rather than drawing another. */}
            {drawForMyself.errorMessage && (
              <div className="panel-muted status-error mb-3 flex items-center justify-between gap-3" role="alert">
                <span>{drawForMyself.errorMessage}</span>
                {drawForMyself.canRetrySave ? (
                  <button type="button" className="btn btn-secondary" onClick={retryDrawForMyself} disabled={isDrawBusy}>Retry</button>
                ) : (
                  <button type="button" className="btn btn-ghost" onClick={drawForMyself.clearError}>Dismiss</button>
                )}
              </div>
            )}
            {!showDrawFilters && (preferencesLoadError || filterSaveStatus === "error") && (
              <div className="status-error mb-3 flex flex-wrap items-center justify-between gap-3" role="alert">
                <p>{preferencesLoadError
                  ? "Couldn't load your saved filters. Retry before changing them."
                  : "Your filters work for this draw, but couldn't be saved for next time."}</p>
                <button type="button" className="btn btn-secondary" onClick={preferencesLoadError ? reloadUserPreferences : retryFilterSave}>
                  Retry
                </button>
              </div>
            )}

            <section className="page-hero relative my-3">
              <div className="mx-auto max-w-5xl">
                <div className="relative" ref={drawBowlRef}>
                  {/* The takeover lifts this bowl out of the page, so it is
                      hidden here for as long as the stage holds it. */}
                  <BowlIllustration
                    className={`mx-auto h-44 w-full max-w-2xl drop-shadow-2xl sm:h-48 md:h-52 ${isDrawBusy ? "invisible" : ""}`}
                    holdState={holdState}
                    slipDrop={slipDrop}
                  />
                </div>

                <BowlStatLine
                  {...statLineInputs}
                  isPending={!isBowlViewSettled}
                  remembered={heldBowlView?.statLine || null}
                  onRunPoolLookups={runDrawPoolLookups}
                  onOpenFilters={() => setShowDrawFilters(true)}
                  onOpenMethodInfo={() => setShowMethodInfo(true)}
                  onOpenPeople={() => openPeople("list")}
                  memberCount={roomPeopleCount}
                  here={awayMemberCount && roomPeopleCount
                    ? { hereCount: roomPeopleCount - awayMemberCount, totalCount: roomPeopleCount }
                    : null}
                  drawMethod={isBowlViewSettled ? drawMethod : heldBowlView?.drawMethod ?? drawMethod}
                  previewCount={isBowlViewSettled ? previewCount : heldBowlView?.previewCount ?? 0}
                />

                {/* Side by side, the same size and both filled: adding is as much
                    what this page is for as drawing, so neither outranks the
                    other. Draw wears the bowl's rose, Add the slips' paper. */}
                <div className="mx-auto mt-4 grid w-full max-w-sm grid-cols-2 items-stretch gap-2.5">
                  <HoldToDrawButton
                    id="bowl-draw"
                    onTap={asksWhoIsHere ? () => openPeople("draw") : null}
                    label={showsTapToDraw ? "Draw" : undefined}
                    onHoldComplete={runDraw}
                    onHoldStateChange={setHoldState}
                    onKeyboardActivate={() => {
                      if (isDrawBusy || isFirstLoad || !canCurrentUserDraw || bowl.remaining.length === 0) return;
                      setShowDrawConfirm(true);
                    }}
                    isLoading={isDrawBusy}
                    disabled={isFirstLoad || !canCurrentUserDraw || bowl.remaining.length === 0 || (!asksWhoIsHere && !isRoomSettled)}
                    mark={televisionPresent ? <TelevisionGlyph className="h-5 w-5 drop-shadow-[0_0_6px_rgba(255,255,255,0.55)]" /> : null}
                    ariaLabel={drawButtonLabel}
                  />
                  <AddMovieButton
                    variant="paper"
                    label={kindWords.add}
                    disabled={isAddBlocked}
                    onClick={() => {
                      setAddGuardMessage(null);
                      bowlAdd?.openBowlAdd(bowlId);
                    }}
                  />
                </div>

                {/* The one place a starter pack is offered rather than found:
                    an empty bowl cannot draw, and the owner is the one who can
                    install a pack. Only once this bowl has actually loaded --
                    a failed read also leaves the list empty, and that bowl
                    is unknown, not empty; and the empty list still showing
                    after a switch from another bowl is that bowl's, not
                    this one's, which isFirstLoad already rules out. The
                    same goes for ownership: the last bowl's owner is not this
                    bowl's until this bowl's access has been read. */}
                {expectsStarterPackOffer && <StarterPackOfferPlaceholder />}
                {!isSlipBowl && !isFirstLoad && !errorMessage && isAccessKnown && isCurrentUserOwner && bowl.remaining.length === 0 && (
                  <StarterPackOffer
                    bowlId={bowlId}
                    onSeeAll={() => navigate(`/bowl/${bowlId}/settings${STARTER_PACK_SHELF_HASH}`)}
                    onInstalled={(slug) => {
                      // The bowl's own read ran while it was empty, so the
                      // pack it now has is only known from here.
                      setInstalledStarterPack(slug);
                      return reloadBowl();
                    }}
                  />
                )}

                {drawGuardMessage && (
                  <p className="mt-2 text-center text-sm text-amber-300">{drawGuardMessage}</p>
                )}

                {addGuardMessage && (
                  <p className="mt-2 text-center text-sm text-amber-300">{addGuardMessage}</p>
                )}
                {isAddBlockedByUndrawnLimit && (
                  <p className="mt-2 text-center text-sm text-amber-300">
                    Bowl is at the undrawn {kindWords.one} limit ({MAX_UNDRAWN_MOVIES_PER_BOWL}).
                  </p>
                )}
              </div>
            </section>

            {/* On a phone it rises from the bottom like every sheet you tap;
                on a wider screen it hangs under the filter icon that opens it. */}
            {showDrawFilters && isSlipBowl && (
              <TagFilterSheet
                dialogRef={filterDialogRef}
                choices={tagChoices}
                excluded={excludedTags}
                onChange={setExcludedTags}
                summary={`${drawPoolCount === drawPoolTotalCount
                  ? `All ${countSlips(bowlKind, drawPoolTotalCount)}`
                  : `${drawPoolCount} of ${countSlips(bowlKind, drawPoolTotalCount)}`} in the draw`}
                onClose={() => setShowDrawFilters(false)}
              />
            )}
            {showDrawFilters && !isSlipBowl && (
              <div
                className="modal-overlay-top modal-overlay-rise z-[70]"
                role="presentation"
                onClick={() => setShowDrawFilters(false)}
              >
                <div
                  className="modal-surface flex max-h-[calc(100dvh-5.5rem)] w-full flex-col overflow-clip sm:max-w-md"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="draw-filters-title"
                  ref={filterDialogRef}
                  tabIndex={-1}
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 px-4 py-3.5 sm:px-5">
                    <div>
                      <h3 id="draw-filters-title" className="text-lg font-semibold text-slate-100">
                        Narrow the draw
                      </h3>
                      {drawPoolStatus === DRAW_POOL_STATUS.manual ? (
                        <button
                          type="button"
                          onClick={runDrawPoolLookups}
                          className="mt-0.5 text-sm font-medium text-rose-300 hover:text-rose-200"
                        >
                          Preview filter matches
                        </button>
                      ) : (
                        <>
                          <p className="mt-0.5 text-sm text-slate-400">
                            {drawPoolStatus === DRAW_POOL_STATUS.counting
                              ? "Checking filter matches…"
                              : drawPoolStatus === DRAW_POOL_STATUS.ready
                                ? `${drawPoolCount} of ${countTitles(drawPoolTotalCount)} eligible`
                                : drawPoolTotalCount === 1
                                  ? "1 eligible title"
                                  : `All ${drawPoolTotalCount} titles eligible`}
                          </p>
                          {drawPoolStatus === DRAW_POOL_STATUS.counting && (
                            <div className="mt-2 w-full max-w-64">
                              <div
                                className="h-1.5 overflow-hidden rounded-full bg-slate-800"
                                role="progressbar"
                                aria-label="Filter lookup progress"
                                aria-valuemin={drawPoolLookupTotal > 0 ? 0 : undefined}
                                aria-valuemax={drawPoolLookupTotal > 0 ? drawPoolLookupTotal : undefined}
                                aria-valuenow={drawPoolLookupTotal > 0 ? drawPoolLookupCompleted : undefined}
                                aria-valuetext={
                                  drawPoolLookupTotal > 0
                                    ? `${drawPoolLookupCompleted} of ${countTitles(drawPoolLookupTotal)} checked`
                                    : "Applying local filters"
                                }
                              >
                                <span
                                  className={`block h-full rounded-full bg-rose-500 transition-[width] duration-200 ${
                                    drawPoolLookupTotal === 0 ? "w-1/3 animate-pulse" : ""
                                  }`}
                                  style={
                                    drawPoolLookupTotal > 0
                                      ? { width: `${drawPoolLookupPercent}%` }
                                      : undefined
                                  }
                                />
                              </div>
                              <p className="mt-1 text-xs text-slate-500">
                                {drawPoolLookupTotal > 0
                                  ? `${drawPoolLookupCompleted} of ${countTitles(drawPoolLookupTotal)} checked`
                                  : "Applying local filters…"}
                              </p>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={resetDrawFilters}
                      className="btn btn-ghost px-3 py-1.5 text-sm text-rose-300"
                      disabled={!didApplyDefaultDrawSettings || isLoadingUserPreferences || Boolean(preferencesLoadError)}
                    >
                      Reset
                    </button>
                  </div>
                  <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">
                    {/* Previews first is set on this device, before the draw,
                        like the filters -- but it is not one of them, so it
                        sits outside their fieldset: a filter read still
                        loading or failed leaves it working, and Reset leaves
                        it alone. The stat line says when it is on. Hidden
                        rather than disabled for someone who cannot draw: it
                        advertises a ceremony they can never start. */}
                    {showsTheaterToggle && (
                      <div className="px-4 pt-3.5 sm:px-5">
                        <TheaterModeToggle
                          enabled={isTheaterModeEnabled}
                          previewCount={theaterTrailerCount}
                          onToggle={(next) => setDeviceDrawSetting("theaterModeEnabled", next)}
                          onPreviewCountChange={(next) =>
                            setDeviceDrawSetting("theaterTrailerCount", next)
                          }
                        />
                      </div>
                    )}
                    <fieldset
                      className="min-w-0 px-4 py-3.5 sm:px-5 disabled:opacity-50"
                      disabled={!didApplyDefaultDrawSettings || isLoadingUserPreferences || Boolean(preferencesLoadError)}
                      aria-label="Draw filters"
                    >
                      <StreamingPreferenceRows
                        idSuffix="draw"
                        services={userStreamingServices}
                        prioritize={prioritizeStreaming}
                        useRank={useStreamingRank}
                        onPrioritizeChange={(checked) => {
                          setPrioritizeStreaming(checked);
                          if (checked) setUseStreamingRank(true);
                        }}
                        onUseRankChange={setUseStreamingRank}
                        onChangeServices={() => navigate("/settings#streaming-services")}
                      />
                      <div className="filter-row text-left">
                        <FilterRow
                          label="Rating"
                          value={ratingSummary}
                          isOpen={showRatingFilters}
                          onToggle={() => setShowRatingFilters((prev) => !prev)}
                          controls="draw-rating-filter-panel"
                        />
                        {showRatingFilters && (
                          <div id="draw-rating-filter-panel" className="mt-2 pb-3">
                            <RatingRangeLadder
                              selectedRatings={selectedRatings}
                              includeUnknown={includeUnknownRatings}
                              onChange={setSelectedRatings}
                              onToggleUnknown={setIncludeUnknownRatings}
                              counts={ratingStacks}
                            />
                          </div>
                        )}
                      </div>
                      <div className="filter-row text-left">
                        <FilterRow
                          label="Genre"
                          value={genreSummary}
                          isOpen={showGenreFilters}
                          onToggle={() => setShowGenreFilters((prev) => !prev)}
                          controls="draw-genre-filter-panel"
                        />
                        {showGenreFilters && (
                          <div id="draw-genre-filter-panel" className="mt-2 pb-3">
                            {drawGenreOptions.length > 0 ? (
                              <GenreFilterChips
                                genres={drawGenreOptions}
                                mode={genreMode}
                                picked={genreMode === GENRE_MODES.only ? selectedGenres || [] : skippedGenres}
                                includeUnknown={includeUnknownGenres}
                                onModeChange={changeGenreMode}
                                onToggle={toggleGenre}
                                onToggleUnknown={setIncludeUnknownGenres}
                              />
                            ) : (
                              <p className="text-xs text-slate-400">No genre data available for current bowl movies.</p>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="filter-row text-left">
                        <FilterRow
                          label="Length"
                          value={runtimeSummary}
                          isOpen={showRuntimeFilters}
                          onToggle={() => setShowRuntimeFilters((prev) => !prev)}
                          controls="draw-runtime-filter-panel"
                        />
                        {showRuntimeFilters && (
                          <div id="draw-runtime-filter-panel" className="mt-3">
                            <FinishByPicker
                              className="mb-4"
                              now={finishBy.now}
                              endsAt={limitEndsAt}
                              onChange={chooseFinishBy}
                            />
                            <RuntimeRangeSlider
                              idPrefix="draw"
                              minMinutes={tonightRuntime.minMinutes}
                              maxMinutes={tonightRuntime.maxMinutes}
                              clockNow={finishBy.now}
                              includeUnknown={includeUnknownRuntime}
                              onChange={({ minMinutes, maxMinutes }) => {
                                setRuntimeMinMinutes(minMinutes);
                                // The shortest thumb leaves tonight's time alone.
                                if (maxMinutes === tonightRuntime.maxMinutes) return;
                                // A dragged longest length holds the length: it
                                // ends tonight's time and becomes the saved one.
                                finishBy.setEndsAt(null);
                                setRuntimeMaxMinutes(maxMinutes);
                              }}
                              onToggleUnknown={setIncludeUnknownRuntime}
                              runtimes={drawRuntimes}
                            />
                          </div>
                        )}
                      </div>
                    </fieldset>
                  </div>
                  <div className="shrink-0 border-t border-slate-800 px-4 py-3 sm:px-5">
                    <div className="mb-3">
                      {preferencesLoadError ? (
                        <div role="alert" className="text-sm text-rose-300">
                          Couldn't load your saved filters.
                          <button type="button" className="ml-2 underline" onClick={reloadUserPreferences}>Retry</button>
                        </div>
                      ) : isLoadingUserPreferences ? (
                        <p role="status" className="text-sm text-slate-400">Loading saved filters…</p>
                      ) : (
                        <>
                          <AutosaveStatus status={filterSaveStatus} />
                          {filterSaveStatus === "error" && (
                            <div role="alert" className="mt-1 text-sm text-rose-300">
                              These filters still work for this draw. Retry to remember them.
                              <button type="button" className="ml-2 underline" onClick={retryFilterSave}>Retry</button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowDrawFilters(false)}
                      className="btn btn-primary w-full"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            )}


            {howWasIt.isPending && (
              <HowWasItPlaceholder raterCount={isFirstLoad ? heldBowlView?.unansweredDraw?.raterCount : howWasIt.unansweredDraw?.raterCount} />
            )}
            {howWasIt.movie && (
              <HowWasItCard
                movie={howWasIt.movie}
                value={howWasIt.group.mine}
                others={howWasIt.group.others}
                me={{ userId: currentUserId, name: displayName }}
                error={howWasItError}
                onDismiss={howWasIt.dismiss}
                onChange={async (next) => {
                  setHowWasItError("");
                  howWasIt.noteRated();
                  const result = await rateWatchedMovie(howWasIt.drawEventId, howWasIt.entry.id, next);
                  if (!result.ok) setHowWasItError(result.message);
                }}
              />
            )}

            <section id="my-movies" className="panel my-movies-panel mt-5 w-full max-w-full min-w-0">
              {/* Wraps only where the heading and "Draw for myself" cannot share
                  a line, the narrowest phones, rather than overlapping. */}
              <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
                <h3 className="min-w-0">
                  <button
                    type="button"
                    className="section-toggle"
                    aria-expanded={showMyMovies}
                    aria-controls={myMoviesBodyId}
                    onClick={() => toggleSection("myMovies")}
                  >
                    <SlipGlyph />
                    <span className="section-title text-base">{kindWords.mine}</span>
                    {/* A phone has room for the number beside "Draw for myself",
                        not the word. */}
                    {typeof myMovieCount === "number" && (
                      <span className="text-xs font-semibold text-slate-400">
                        <span className="sm:hidden">{myMovieCount}</span>
                        <span className="hidden sm:inline">{countSlips(bowlKind, myMovieCount)}</span>
                      </span>
                    )}
                    <SectionChevron open={showMyMovies} />
                  </button>
                </h3>
                {showMyMovies && !isSearchingMyMovies && myMovies.length > LIST_SEARCH_THRESHOLD && (
                  <HeaderSearchButton label="Search my movies" onClick={() => setMyMoviesSearch({ bowlId, query: "" })} />
                )}
              </div>

              {/* Closed means no body at all: not the loading placeholder, and
                  not the empty line either. */}
              {showMyMovies && (
                <div id={myMoviesBodyId} className="mt-3">
                  {isHoldingMyMovies && showsMyMovies ? (
                    // Padded as the strip's own row is, so the cards replace it
                    // without the panel changing height.
                    <div className="mt-1 pb-3 pt-1">
                      <MovieStripSkeleton
                        label={inBowlWords(bowlKind, "Loading your movies…")}
                        count={Math.min(Math.max(heldBowlView?.myMovieCount || 4, 1), 12)}
                        scrollable
                      />
                    </div>
                  ) : isFirstLoad || myMovies.length === 0 ? (
                    <p className="text-sm text-slate-400">{kindWords.empty}</p>
                  ) : (
                    <MyMoviesStrip
                      bowlId={bowlId}
                      movies={myMovies}
                      userStreamingServices={userStreamingServices}
                      fetchProviders={filterMetadataFetchers?.fetchProviders}
                      eligibilityStatus={myMovieEligibilityStatus}
                      eligibleMovieIds={eligibleMyMovieIds}
                      onRunEligibilityLookups={runMyMovieEligibilityLookups}
                      drawMethod={drawMethod}
                      packPeople={packPeople}
                      isSearching={isSearchingMyMovies}
                      query={myMoviesQuery}
                      onQueryChange={(query) => setMyMoviesSearch({ bowlId, query })}
                      onCloseSearch={() => setMyMoviesSearch(null)}
                      onTogglePin={async (movie, pinned) => {
                        setMyMoviesErrorMessage(null);
                        const result = await handleSetMoviePin(movie.id, pinned);
                        if (!result.ok) {
                          setMyMoviesErrorMessage(result.message);
                        }
                      }}
                      onViewMovie={(movie, shownMovies) => openStripDetail("mine", movie, shownMovies)}
                    />
                  )}
                </div>
              )}
              {watchedNotice?.bowlId === bowlId && (
                <WatchedItNotice
                  title={watchedNotice.title}
                  error={watchedNotice.error}
                  isUndoing={watchedNotice.isUndoing}
                  onUndo={watchedNotice.entryId ? undoWatched : null}
                  onDismiss={() => setWatchedNotice(null)}
                />
              )}
              {myMoviesErrorMessage && <p className="mt-2 text-sm text-rose-300">{myMoviesErrorMessage}</p>}
            </section>

            {/* The year recap is not shipping this year
                (output/designs/year-recap.md); YearRecap still builds and
                tests on its own, so bringing it back is this one mount. */}

            <section id="watched" className="panel-muted watched-panel mt-4 w-full max-w-full min-w-0 overflow-x-auto">
                <WatchedMoviesStrip
                  key={bowlId}
                  movies={bowl.watched}
                  ratings={watchedRatings}
                  isExpanded={showWatched}
                  isLoading={isFirstLoad}
                  heldCount={isFirstLoad ? heldBowlView?.watchedCount ?? null : null}
                  onToggleExpanded={() => toggleSection("watched")}
                  onSelectMovie={(movie, shownMovies) => openStripDetail("watched", movie, shownMovies)}
                />
                {readdErrorMessage && (
                  <p className="mt-2 text-sm text-amber-300">{inBowlWords(bowlKind, readdErrorMessage)}</p>
                )}
            </section>
            

            {showPeople && (
              <BowlPeopleSheet
                rows={bowlPeopleRows}
                invites={bowlPeople.invites}
                status={bowlPeople.status}
                memberCount={currentBowlMemberCount}
                reach={drawMethodBucketsByContributor ? drawPoolContributorReach : null}
                showLeftOut={drawMethodBucketsByContributor}
                showCounts={!skipSeen.isPending && (drawPoolStatus === DRAW_POOL_STATUS.ready || drawPoolStatus === DRAW_POOL_STATUS.unfiltered)}
                isOwner={isCurrentUserOwner}
                onInvite={() => navigate(`/invites?bowl=${bowlId}#invite-people`)}
                onClose={() => { setShowPeople(false); setPeopleMode("list"); }}
                turns={rotationTurns}
                isOrderPending={isRotationOrderPending}
                awayKeys={awayKeys}
                onToggleHere={hasRoomToAsk ? toggleAway : null}
                mode={peopleMode}
                skipAsk={skipAsk}
                onSkipAskChange={hasRoomToAsk ? setSkipAsk : null}
                drawsForMyself={drawsForMyself}
                mix={canCurrentUserDraw && !isSlipBowl ? {
                  getLink: bowlMix.getLink,
                  setWatching: bowlMix.setWatching,
                } : null}
                finishBy={!isSlipBowl && !drawsForMyself ? {
                  now: finishBy.now,
                  endsAt: limitEndsAt,
                  onChange: chooseFinishBy,
                } : null}
                skipSeen={skipSeen.isOffered && canCurrentUserDraw && !drawsForMyself ? {
                  on: skipSeen.on,
                  count: skipSeen.count,
                  failed: skipSeen.failed,
                  onChange: skipSeen.setOn,
                  onRetry: skipSeen.retry,
                } : null}
                forMyself={drawsForMyself ? {
                  scope: drawForMyself.scope,
                  onScopeChange: drawForMyself.setScope,
                  counts: drawForMyself.isLoading || drawForMyself.loadError ? null : drawForMyself.counts,
                  bowlName: displayBowlName,
                  loadError: drawForMyself.loadError,
                  onRetry: drawForMyself.reload,
                } : null}
                canDraw={(drawsForMyself
                  ? !drawForMyself.isLoading && (drawForMyself.canRetrySave || drawForMyself.scopedRows.length > 0)
                  : hasPresentSlips) && !isDrawBusy && isRoomSettled}
                onDraw={() => {
                  setShowPeople(false);
                  setPeopleMode("list");
                  runDraw();
                }}
              />
            )}
            {showMethodInfo && (
              <DrawMethodInfoModal
                drawMethod={drawMethod}
                contributorReach={drawPoolContributorReach}
                onChange={isCurrentUserOwner ? () => navigate(`/bowl/${bowlId}/settings#drawing`) : null}
                onClose={() => setShowMethodInfo(false)}
              />
            )}
            {showDrawConfirm && (
              <div className="modal-overlay modal-overlay-rise z-[70]" role="presentation">
                <div className="modal-surface max-w-md p-5 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="draw-confirm-title">
                  <h3 id="draw-confirm-title" className="text-lg font-semibold text-slate-100">{kindWords.reveal}</h3>
                  <p className="mt-2 text-sm text-slate-400">
                    {inBowlWords(bowlKind, "Drawing will reveal one hidden title from this bowl to everyone here.")}
                  </p>
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowDrawConfirm(false)}
                      className="btn btn-secondary"
                      disabled={isDrawing}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={runDraw}
                      className="btn btn-danger"
                      disabled={isDrawing}
                    >
                      {isDrawing ? "Drawing..." : kindWords.revealAction}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {/* Over the reveal rather than instead of it: the pick is shown
                first and the previews play on top, so backing out at any point
                lands on the drawn movie with nothing lost. */}
            {isTheaterPlaying && drawnMovie && (
              <TheaterPreroll
                queue={trailerQueue}
                featureTitle={drawnMovie.title || ""}
                featureServiceName={autoStartCandidate?.serviceName}
                handsOff={Boolean(autoStartCandidate)}
                captions={Boolean(deviceDrawSettings.prerollCaptionsEnabled)}
                onFinish={endTheater}
                onComplete={completeTheater}
              />
            )}
            {drawnMovie && isSlipBowl && (
              <SlipSheet slip={drawnMovie} onClose={closeReveal} />
            )}
            {selectedDetailMovie && isSlipBowl && (
              <SlipSheet
                slip={selectedDetailMovie}
                onClose={() => {
                  setSelectedDetailMovie(null);
                  setSelectedDetailContext(null);
                }}
                onDelete={
                  selectedDetailContext === "myAdds"
                    ? confirmAndDeleteMovie
                    : selectedDetailContext === "watched" && isCurrentUserOwner
                      ? (slip) => {
                          setReaddErrorMessage(null);
                          setSelectedDetailMovie(null);
                          setSelectedDetailContext(null);
                          setPendingRemoveWatchedMovie(slip);
                        }
                      : null
                }
                deleteLabel={selectedDetailContext === "watched" ? "Remove from history" : "Remove from bowl"}
                primaryActionLabel={
                  selectedDetailContext === "watched" && canReturnDrawToBowl(selectedDetailMovie)
                    ? "Move to Bowl"
                    : null
                }
                onPrimaryAction={
                  selectedDetailContext === "watched" && canReturnDrawToBowl(selectedDetailMovie)
                    ? async (slip) => {
                        setReaddErrorMessage(null);
                        setSelectedDetailMovie(null);
                        setSelectedDetailContext(null);
                        setPendingReaddMovie(slip);
                      }
                    : null
                }
              />
            )}
            {drawnMovie && !isSlipBowl && (
              <AddMovieModal
                movie={drawnMovie}
                isObscured={isTheaterPlaying}
                userStreamingServices={userStreamingServices}
                webLaunchCandidate={preferredWebLaunchCandidate}
                rentCandidate={drawnMovieRentCandidate}
                tonight={drawnMovie.isDrawForMyself ? null : { bowlName: displayBowlName }}
                detailPrimaryActionNote={drawnMovie.isDrawForMyself ? describeDrawForMyself(drawnMovie) : undefined}
                onAddService={
                  !isLoadingUserPreferences && !preferencesLoadError
                    ? (service) => saveStreamingServices([...userStreamingServices, service])
                    : null
                }
                onClose={closeReveal}
              />
            )}
            {selectedDetailMovie && markingWatchedId === selectedDetailMovie.id && (
              <WatchedItSheet
                movie={selectedDetailMovie}
                people={watchedItPeople}
                isLoadingPeople={bowlPeople.status === "loading" || bowlPeople.status === "idle"}
                peopleCount={currentBowlMemberCount || 1}
                bowlName={displayBowlName}
                onSave={markWatched}
                onClose={() => setMarkingWatchedId(null)}
              />
            )}
            {selectedDetailMovie && !isSlipBowl && (
              <AddMovieModal
                movie={selectedDetailMovie}
                isObscured={markingWatchedId === selectedDetailMovie.id}
                onStep={detailPosition ? stepStripDetail : null}
                position={detailPosition}
                neighbors={detailPosition ? { prev: liveStripMovies[detailIndex - 1], next: liveStripMovies[detailIndex + 1] } : null}
                departureBowlId={bowlId}
                userStreamingServices={userStreamingServices}
                showWhereToWatch={selectedDetailContext !== "watched"}
                showWikipediaLink={selectedDetailContext === "watched"}
                onDeleteMovie={
                  selectedDetailContext === "myAdds"
                    ? confirmAndDeleteMovie
                    : selectedDetailContext === "watched" && isCurrentUserOwner
                      ? (movie) => {
                          setReaddErrorMessage(null);
                          setSelectedDetailMovie(null);
                          setSelectedDetailContext(null);
                          setPendingRemoveWatchedMovie(movie);
                        }
                      : null
                }
                deleteActionAriaLabel={
                  selectedDetailContext === "watched"
                    ? `Remove "${selectedDetailMovie.title}" from this bowl's ${isSlipBowl ? `${kindWords.drawn} list` : "watched history"}`
                    : null
                }
                pinDisabledReason={detailPinDisabledReason}
                onTogglePin={canManageDetailPin
                  ? async (pinned) => {
                      const movieId = selectedDetailMovie.id;
                      const result = await handleSetMoviePin(movieId, pinned);
                      if (result?.ok) {
                        setSelectedDetailMovie((current) => current?.id === movieId
                          ? { ...current, is_pinned: result.movie?.is_pinned ?? pinned }
                          : current);
                      }
                      return result;
                    }
                  : null}
                detailPrimaryActionLabel={
                  selectedDetailContext === "watched" && canReturnDrawToBowl(selectedDetailMovie)
                    ? "Move to Bowl"
                    : selectedDetailContext === "pack"
                      ? "Claim"
                      : selectedDetailContext === "myAdds"
                        ? <><TicketGlyph /> I watched it</>
                        : null
                }
                detailPrimaryActionError={
                  selectedDetailContext === "pack" && claimError?.movieId === selectedDetailMovie.id
                    ? claimError.message
                    : ""
                }
                isDetailPrimaryActionLoading={
                  selectedDetailContext === "pack" && claimingPackMovieIds.has(selectedDetailMovie.id)
                }
                onDetailPrimaryAction={
                  selectedDetailContext === "watched" && canReturnDrawToBowl(selectedDetailMovie)
                    ? async (movie) => {
                        setReaddErrorMessage(null);
                        setSelectedDetailMovie(null);
                        setSelectedDetailContext(null);
                        setPendingReaddMovie(movie);
                      }
                    : selectedDetailContext === "pack"
                      ? claimPackMovie
                      : selectedDetailContext === "myAdds"
                        ? () => setMarkingWatchedId(selectedDetailMovie.id)
                        : null
                }
                rating={
                  selectedDetailContext === "watched" && selectedDetailMovie.ownWatchEntry && watchedRatings
                    ? (() => {
                        const drawEventId = selectedDetailMovie.drawEventId ?? selectedDetailMovie.id;
                        const group = watchedRatings.get(drawEventId) || { mine: null, others: [] };
                        return {
                          value: group.mine,
                          others: group.others,
                          me: { userId: currentUserId, name: displayName },
                          error: watchedRatingError,
                          onChange: async (next) => {
                            setWatchedRatingError("");
                            const result = await rateWatchedMovie(drawEventId, selectedDetailMovie.ownWatchEntry.id, next);
                            if (!result.ok) setWatchedRatingError(result.message);
                          },
                        };
                      })()
                    : null
                }
                personalComment={
                  selectedDetailContext === "watched" && selectedDetailMovie.ownWatchEntry
                    ? {
                        entryId: selectedDetailMovie.ownWatchEntry.id,
                        note: selectedDetailMovie.ownWatchEntry.personal_note,
                        collapsed: true,
                        onSave: async (note) => {
                          const entryId = selectedDetailMovie.ownWatchEntry.id;
                          const result = await updateOwnWatchComment(entryId, note);
                          if (result.ok) {
                            setSelectedDetailMovie((current) => current?.ownWatchEntry?.id === entryId
                              ? { ...current, ownWatchEntry: { ...current.ownWatchEntry, personal_note: result.note } }
                              : current);
                          }
                          return result;
                        },
                      }
                    : null
                }
                onEditNote={
                  selectedDetailContext === "myAdds"
                    ? async (note) => {
                        const movieId = selectedDetailMovie.id;
                        const result = await handleUpdateMovieNote(movieId, note);
                        if (result?.ok) {
                          setSelectedDetailMovie((current) => (current?.id === movieId
                            ? { ...current, note: result?.movie?.note ?? null }
                            : current));
                        }
                        return result;
                      }
                    : null
                }
                onClose={() => {
                  setSelectedDetailMovie(null);
                  setSelectedDetailContext(null);
                  setClaimError(null);
                }}
              />
            )}
            {pendingReaddMovie && (
              <div className="modal-overlay modal-overlay-rise z-[70]" role="presentation">
                <div className="modal-surface max-w-md p-5 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="readd-confirm-title">
                  <h3 id="readd-confirm-title" className="text-lg font-semibold text-slate-100">
                    {isSlipBowl ? "Put it back in the bowl?" : "Put movie back in bowl?"}
                  </h3>
                  <div className="mt-2 space-y-2 text-sm text-slate-400">
                    <p>
                      This puts "{pendingReaddMovie.title}" back into the bowl for everyone.
                    </p>
                    {!isSlipBowl && (
                      <p>
                        The Watch History entries created by that pick are removed for
                        everyone.
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingReaddMovie(null)}
                      className="btn btn-secondary"
                      disabled={isReadding}
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (isReadding) return;
                        if ((bowl.remaining || []).length >= MAX_UNDRAWN_MOVIES_PER_BOWL) {
                          setReaddErrorMessage(
                            `Bowl is at the undrawn ${kindWords.one} limit (${MAX_UNDRAWN_MOVIES_PER_BOWL}).`
                          );
                          setPendingReaddMovie(null);
                          return;
                        }
                        setIsReadding(true);
                        const drawEventId = pendingReaddMovie?.drawEventId ?? pendingReaddMovie?.id;
                        const result = await handleReaddMovie(drawEventId);
                        setIsReadding(false);
                        setPendingReaddMovie(null);
                        const ok = result === true || result?.ok === true;
                        if (!ok) {
                          setReaddErrorMessage(
                            result?.message || "Could not re-add this movie. Please try again."
                          );
                        }
                      }}
                      className="btn btn-primary"
                      disabled={isReadding}
                    >
                      {isReadding ? "Putting it back..." : isSlipBowl ? "Put it back" : "Put movie back in bowl"}
                    </button>
                  </div>
                </div>
              </div>
            )}
            <ConfirmDialog {...confirmDialogProps} />
            {pendingRemoveWatchedMovie && (
              <div className="modal-overlay modal-overlay-rise z-[70]" role="presentation">
                <div className="modal-surface max-w-md p-5 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="remove-watched-confirm-title">
                  <h3 id="remove-watched-confirm-title" className="text-lg font-semibold text-slate-100">
                    {isSlipBowl ? `Remove from ${kindWords.drawn}?` : "Remove from watched history?"}
                  </h3>
                  <div className="mt-2 space-y-2 text-sm text-slate-400">
                    <p>
                      "{pendingRemoveWatchedMovie.title}" leaves this bowl's {isSlipBowl ? kindWords.drawn : "watched"} list for
                      everyone. It does not go back in the bowl.
                    </p>
                    {!isSlipBowl && (
                      <p>
                        Each person's own Watch History keeps it. Anyone who didn't watch it can
                        remove their entry there.
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setPendingRemoveWatchedMovie(null)}
                      className="btn btn-secondary"
                      disabled={isRemovingWatched}
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (isRemovingWatched) return;
                        setIsRemovingWatched(true);
                        const drawEventId =
                          pendingRemoveWatchedMovie?.drawEventId ?? pendingRemoveWatchedMovie?.id;
                        const result = await handleRemoveFromWatched(drawEventId);
                        setIsRemovingWatched(false);
                        setPendingRemoveWatchedMovie(null);
                        if (!result?.ok) {
                          setReaddErrorMessage(
                            result?.message ||
                              (isSlipBowl
                                ? `Could not remove this ${kindWords.one} from ${kindWords.drawn}. Please try again.`
                                : "Could not remove this movie from the watched history. Please try again.")
                          );
                        }
                      }}
                      className="btn btn-danger"
                      disabled={isRemovingWatched}
                    >
                      {isRemovingWatched ? "Removing..." : isSlipBowl ? `Remove from ${kindWords.drawn}` : "Remove from watched"}
                    </button>
                  </div>
                </div>
              </div>
            )}
            {drawForMyself.revealRun && <SoloDrawReveal run={drawForMyself.revealRun} />}
            {isDrawing && revealRun && (
              <DrawRevealStage
                method={getDrawMethod(revealRun.reveal?.methodId ?? revealRun.methodId)}
                preview={revealRun.preview}
                previewAt={revealRun.previewAt}
                reveal={revealRun.reveal}
                resultAt={revealRun.resultAt}
                startedAt={revealRun.startedAt}
                title={revealRun.title}
                originRect={revealRun.originRect}
                reducedMotion={revealRun.reducedMotion}
                drawnBy={revealRun.drawnBy || ""}
                onPhaseChange={setRevealPhase}
              />
            )}
            {isDrawing && <DrawAnimationModal detail={getDrawRevealAnnouncement(revealRun?.reveal, revealPhase)} drawnBy={revealRun?.drawnBy} />}
            <BowlPicker
              isOpen={isPickerOpen}
              bowls={accountBowls}
              currentBowlId={bowlId}
              homeBowlId={defaultBowlId}
              currentBowlName={displayBowlName}
              isLoading={isBowlContextLoading}
              loadError={bowlContextError}
              onRetry={() => refreshBowlContext({ force: true })}
              onSelectBowl={handleSelectBowl}
              onMakeHome={handleMakeHome}
              isSavingHome={savingDefault}
              homeError={homeError}
              homeMessage={homeMessage}
              onCreateBowl={handleCreateFromPicker}
              isCreateLimitReached={isCreateBowlLimitReached}
              createLimitMessage={`You can create up to ${MAX_BOWLS_PER_USER} bowls.`}
              triggerRef={pickerTriggerRef}
              onClose={() => setIsPickerOpen(false)}
            />
            <CreateBowlModal
              isOpen={isCreateBowlOpen}
              bowlName={newBowlName}
              inviteEmails={createInviteEmails}
              onChangeBowlName={setNewBowlName}
              onChangeInviteEmails={setCreateInviteEmails}
              onCreate={handleCreateBowl}
              onClose={closeCreateBowl}
              isCreating={isCreatingBowl}
              errorMessage={createErrorMessage}
              kind={newBowlKind}
              onChangeKind={setNewBowlKind}
              emoji={newBowlEmoji}
              onChangeEmoji={setNewBowlEmoji}
            />
            {createActionMessage && !isCreateBowlOpen && (
              <div className="status-success mt-3" role="status">{createActionMessage}</div>
            )}
        </div>
    </BowlKindProvider>
    );
}

// The section's own mark: a folded slip, the thing you put in the bowl.
function SlipGlyph() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="section-glyph section-glyph-mine"><path d="M3.5 8.2 18.6 5l1.9 9.6-15.1 3.2z" fill="currentColor" /><path d="M4.4 12.6l15.1-3.2" stroke="rgba(2,4,10,0.55)" strokeWidth="1.2" /></svg>
  );
}

