// MovieSearch component handles querying TMDB and returning selectable results.
import { useState, useEffect, useRef, useImperativeHandle, useCallback } from "react";
import { getPosterUrl } from "../utils/getPosterUrl";
import { fetchStreamingProviders } from "../lib/streamingProviders";
import DepartureNotice from "./DepartureNotice";
import { matchUserServices, normalizeStreamingServices } from "../utils/streamingServices";
import { isOwnedService } from "../utils/ownedMovies";
import { isMovieOwned } from "../lib/ownedMovies";
import { useOwnedMoviesVersion } from "../hooks/useOwnedMovies";
import AddMovieModal from "./AddMovieModal";
import { getTmdbMovieDetails, searchTmdbMovies, suggestTmdbQuery } from "../lib/tmdbApi";
import { describeNetworkError } from "../utils/networkErrors";
import { MAX_MOVIE_NOTE_LENGTH, normalizeMovieNote } from "../utils/movieNote";

// The longest query the search endpoint treats as a title or a name.
const MAX_VOICE_TRANSCRIPT_LENGTH = 100;
import { getMovieIdentityLabel } from "../utils/movieIdentity";
import { getSearchReleaseLabel } from "../utils/movieReleaseStatus";
import { createEmptyStreamingProviderData } from "../utils/tmdbWatchProviders";
import usePersonDiscovery from "../hooks/usePersonDiscovery";
import { queryMatchesName } from "../utils/peopleMatch";
import { formatWatchedSpoken, formatWatchedStub } from "../utils/searchMarks";
import { shouldDescribe } from "../utils/describedSearch";
import { describeSearch } from "../lib/describedSearch";
import bowlImage from "../assets/movie-bowl.webp";
import ServiceLogo from "./ServiceLogo";

const PROVIDER_ENRICHMENT_LIMIT = 8;
// How long title results wait for the people lookup that started with them.
// Long enough that the People row usually lands with the movies rather than
// above rows already on screen; short enough that titles never feel held up.
const PEOPLE_SETTLE_MS = 400;
// A search this short that finds nothing is still being typed, not misspelled.
const SUGGESTION_MIN_QUERY_LENGTH = 4;
// TMDB can answer a misspelling with a stray title or two it matched some other
// way -- "scorcese" finds Casino, through something other than its title. A
// handful of results, none of which the typed words start, still reads as a
// miss. More than that is a real answer spelled differently ("spiderman" for
// Spider-Man) and is left alone.
const SUGGESTION_STRAY_RESULT_LIMIT = 3;

function looksLikeAMiss(query, results) {
    if (results.length === 0) return true;
    return results.length <= SUGGESTION_STRAY_RESULT_LIMIT
        && !results.some((movie) => queryMatchesName(query, movie?.title || movie?.original_title));
}
const EMPTY_RESULTS_QUERY = { query: "", correctedFrom: null };
const PROVIDER_ENRICHMENT_CONCURRENCY = 4;

function possessive(name) {
    return `${name}\u2019s`;
}

function getProfileUrl(person) {
    return person?.profilePath ? `https://image.tmdb.org/t/p/w185${person.profilePath}` : null;
}

function appendUniqueMovies(current, incoming) {
    const seen = new Set(current.map((movie) => movie.id));
    return [...current, ...incoming.filter((movie) => !seen.has(movie.id))];
}

async function mapWithConcurrency(items, concurrency, mapper) {
    const results = new Array(items.length);
    let nextIndex = 0;

    const workers = Array.from(
        { length: Math.min(concurrency, items.length) },
        async () => {
            while (nextIndex < items.length) {
                const index = nextIndex;
                nextIndex += 1;
                results[index] = await mapper(items[index], index);
            }
        }
    );

    await Promise.all(workers);
    return results;
}

// One line of availability per result. It says what is known and nothing
// more: a check still running is a shimmer, a failed check says so, and a row
// that was never checked says nothing rather than implying there is nothing.
function describeResultAvailability(providerEntry, userStreamingServices, isOwned = false) {
    if (!providerEntry) return null;
    if (providerEntry.status === "loading") return { tone: "loading" };
    if (providerEntry.status === "failed") {
        return { tone: "quiet", text: "Couldn\u2019t check availability" };
    }
    // A movie you marked is yours whatever your services say, and it is said
    // in words rather than as "On I have it". The mark is read live, not from
    // the provider answer, which keeps whatever it was when fetched.
    const providers = (providerEntry.data?.providers || []).filter((name) => !isOwnedService(name));
    const mine = matchUserServices(providers, userStreamingServices);
    if (mine.length > 0 || isOwned) {
        const others = providers.length - mine.length;
        const where = [isOwned ? "You have it" : null, mine.length > 0 ? `On ${mine.join(", ")}` : null];
        return {
            tone: "mine",
            text: `${where.filter(Boolean).join(" \u00b7 ")}${others > 0 ? ` \u00b7 +${others} more` : ""}`,
        };
    }
    if (providers.length > 0) return { tone: "quiet", text: providers.join(", ") };
    return { tone: "quiet", text: "Not on free or included US services" };
}

// A described search's recognized titles, then whatever its terms found.
function withPicksFirst(picks = [], results = []) {
    const pickIds = new Set((picks || []).map((movie) => movie.id));
    return [...(picks || []), ...(results || []).filter((movie) => !pickIds.has(movie.id))];
}

export default function MovieSearch({
    onAddMovie,
    onSubmitMovie,
    inlineDetails = false,
    disabled = false,
    submissionPending = false,
    hideResults = false,
    searchHeader = null,
    searchFooter = null,
    alternateBody = null,
    feedback = null,
    autoFocusSearch = true,
    controllerRef = null,
    initialSearchTerm = "",
    onDetailChange,
    onDraftChange,
    onSearchFocus,
    detailActionLabel = "Add Movie",
    userStreamingServices = [],
    includeComment = true,
    // (movie) => mark from utils/searchMarks, or null when nothing is known.
    getResultMark = null,
    // Adding several from one search: a successful add leaves the query and
    // its results where they are, and marks the row instead of clearing it.
    keepResultsAfterAdd = false,
    // TMDB ids added from this sheet, whose rows wear the fresh mark. With
    // onUndoAdd that mark is the way to take the movie back out.
    justAddedIds = null,
    onUndoAdd = null,
    // (movie, posterElement) after a successful add from the list, so the
    // sheet can show the movie going into the bowl.
    onAdded = null,
}) {
    // Controlled input state for the search field
    // Re-renders the rows when a mark changes on a result's sheet.
    useOwnedMoviesVersion();
    const [searchTerm, setSearchTerm] = useState(initialSearchTerm);
    const [searchResults, setSearchResults] = useState([]);
    // What the results on screen were searched for. After a misspelling found
    // nothing, that is the suggestion rather than the words in the field,
    // which stay as typed.
    const [resultsQuery, setResultsQuery] = useState(EMPTY_RESULTS_QUERY);
    const [isSearching, setIsSearching] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [searchError, setSearchError] = useState(null);
    // A search that could not run, kept apart from searchError, which also
    // carries failed adds: only a failed search gets "Try again", and it must
    // never read as a search that found nothing.
    const [searchFailure, setSearchFailure] = useState(null);
    const [loadMoreError, setLoadMoreError] = useState(null);
    const [searchPage, setSearchPage] = useState(1);
    const [totalPages, setTotalPages] = useState(0);
    const [totalResults, setTotalResults] = useState(0);
    const [voiceError, setVoiceError] = useState(null);
    const [isVoiceSupported, setIsVoiceSupported] = useState(false);
    const [isListening, setIsListening] = useState(false);
    const [voiceStatusMessage, setVoiceStatusMessage] = useState("");
    // What the recognizer has heard so far, shown in the field while listening.
    // It stays out of searchTerm until listening ends, so the words appearing
    // never start a search of their own.
    const [voiceTranscript, setVoiceTranscript] = useState("");
    const [highlightedIndex, setHighlightedIndex] = useState(0);
    // Which row's + is in flight, so only that row shows it; the rest disable.
    const [addingMovieId, setAddingMovieId] = useState(null);
    const [providersByMovieId, setProvidersByMovieId] = useState({});
    const [detailMovie, setDetailMovie] = useState(null);
    const [detailActionError, setDetailActionError] = useState("");
    const [locallyAdding, setIsAdding] = useState(false);
    const isAdding = locallyAdding || disabled;
    const isSubmitting = locallyAdding || submissionPending;
    const submittingRef = useRef(false);
    const [commentDraft, setCommentDraft] = useState("");
    // Described search: null for an ordinary search; "ready" when the model
    // read it; or "unavailable" when a description went unread because no
    // model answered.
    const [smartSearch, setSmartSearch] = useState(null);
    const inputRef = useRef(null);
    const scrollRef = useRef(null);
    const latestRequestRef = useRef(0);
    const recognitionRef = useRef(null);
    const isMountedRef = useRef(true);
    const suppressNextAutoSearchRef = useRef(false);
    const finalTranscriptRef = useRef("");
    const heardTranscriptRef = useRef("");
    const [focusRequest, setFocusRequest] = useState(0);
    const handledFocusRequest = useRef(0);
    const discovery = usePersonDiscovery();
    const {
        searchPeople,
        offerPeople,
        clearPeople,
        openPerson,
        closePerson,
        reset: resetDiscovery,
    } = discovery;
    // Which person chip the arrow keys are on; null means the highlight is in
    // the movies, where a bare Enter has always added the first one.
    const [highlightedPerson, setHighlightedPerson] = useState(null);
    const gridRef = useRef(null);
    const keyboardMovedRef = useRef(false);
    const providersRef = useRef({});
    providersRef.current = providersByMovieId;
    const personView = discovery.person;
    const visiblePeople = !personView && Boolean(resultsQuery.query)
        && discovery.peopleResult.query === resultsQuery.query
        ? discovery.peopleResult.people
        : [];
    // The movies on screen: a chosen person's, or the title results.
    const listMovies = personView ? discovery.visibleMovies : searchResults;

    // Set when a kept search hands focus back: the next title typed replaces
    // the last one instead of being appended to it.
    const selectOnFocusRef = useRef(false);
    // How the last control in the sheet was pressed. Pointer and key
    // listeners on the whole search see it before any button handles it.
    const lastInputRef = useRef("keyboard");
    const [undoingId, setUndoingId] = useState(null);

    useEffect(() => {
        if (focusRequest === handledFocusRequest.current || isAdding || detailMovie) return;
        if (inputRef.current?.closest("[hidden]")) return;
        inputRef.current?.focus();
        if (selectOnFocusRef.current) inputRef.current?.select();
        selectOnFocusRef.current = false;
        handledFocusRequest.current = focusRequest;
    }, [focusRequest, isAdding, detailMovie]);

    const stopRecognition = () => {
        if (recognitionRef.current) {
            recognitionRef.current.stop();
        }
    };

    const buildCustomMovie = (title) => ({
        id: null,
        title,
        release_date: null,
        runtime: null,
        genres: [],
        overview: null,
        poster_path: null,
        streamingProviders: [],
        streamingProviderLogos: {},
        streamingAvailability: createEmptyStreamingProviderData("US").availability,
        streamingWatchUrl: null,
        streamingProviderStatus: "unavailable",
        streamingRegion: "US",
        streamingFetchedAt: null,
        isCustomEntry: true,
    });

    // The comment belongs to one movie, so it is written in that movie's details
    // and attached only from there. Quick add and custom titles carry none.
    const attachCurrentComment = (movie) =>
        includeComment
            ? { ...movie, note: normalizeMovieNote(commentDraft) }
            : movie;


    const enrichProviders = useCallback(async (movies, requestId) => {
        const targets = movies.slice(0, PROVIDER_ENRICHMENT_LIMIT);
        if (targets.length === 0) return;

        setProvidersByMovieId((previous) => {
            const next = { ...previous };
            targets.forEach((movie) => {
                if (!next[movie.id]) next[movie.id] = { status: "loading", data: null };
            });
            return next;
        });

        const entries = await mapWithConcurrency(
            targets,
            PROVIDER_ENRICHMENT_CONCURRENCY,
            async (movie) => {
                const data = await fetchStreamingProviders(movie.id, { region: "US" });
                return [movie.id, { status: data.status || "ready", data }];
            }
        );

        if (requestId !== latestRequestRef.current) return;
        setProvidersByMovieId((previous) => {
            const next = { ...previous };
            entries.forEach(([movieId, entry]) => {
                next[movieId] = entry;
            });
            return next;
        });
    }, []);

    const handleSearch = useCallback(async (query, { page = 1, append = false } = {}) => {
        const trimmedQuery = query.trim();
        if (!trimmedQuery) return;

        const requestId = append
            ? latestRequestRef.current
            : latestRequestRef.current + 1;
        if (!append) latestRequestRef.current = requestId;
        setLoadMoreError(null);
        if (append) {
            setIsLoadingMore(true);
        } else {
            setSearchError(null);
            setSearchFailure(null);
            setIsSearching(true);
            setSearchResults([]);
            setProvidersByMovieId({});
            setSearchPage(1);
            setTotalPages(0);
            setTotalResults(0);
            setHighlightedPerson(null);
            setResultsQuery({ query: trimmedQuery, correctedFrom: null });
            setSmartSearch(null);
            closePerson();
        }
        // Fired beside the title search, never before it. A People row that
        // lands after the movies still shows -- whether a name finds its
        // person cannot depend on which request happened to win -- but the
        // titles give it a brief moment first, so it rarely pushes rows down.
        let peopleSettled = append ? null : searchPeople(trimmedQuery);

        try {
            let data = await searchTmdbMovies(trimmedQuery, { page });
            if (requestId !== latestRequestRef.current) return;

            // A description goes to the model only once title and people
            // search have both missed it. What it finds replaces the title
            // results. Returns whether the model was asked at all.
            let smart = null;
            const askModel = async () => {
                try {
                    const described = await describeSearch(trimmedQuery);
                    if (requestId !== latestRequestRef.current) return true;
                    if (described?.status === "ok") {
                        smart = { status: "ready" };
                        // The model read the words as typed, never a suggestion.
                        setResultsQuery({ query: trimmedQuery, correctedFrom: null });
                        // Whoever the model named is a person to open, as
                        // a typed name would be.
                        offerPeople(trimmedQuery, described.people);
                        const found = withPicksFirst(described.picks || [], described.results);
                        data = { page: 1, totalPages: 1, totalResults: found.length, results: found };
                    } else if (described?.status === "unavailable") {
                        smart = { status: "unavailable" };
                    }
                } catch (error) {
                    // The title search still answered; a description that
                    // could not be searched is only that, not a failed search.
                    if (requestId !== latestRequestRef.current) return true;
                    console.warn("[MovieSearch] Described search failed", error);
                }
                return true;
            };

            // Something that reads as a description goes to the model before
            // the spelling retry, which would otherwise "correct" it by
            // dropping words -- "brad pitt baseball movie" into "brad pitt",
            // who people search then finds, and the model never hears it.
            let askedModel = false;
            if (!append && peopleSettled && shouldDescribe(trimmedQuery, data.results || []) && (await peopleSettled).length === 0) {
                if (requestId !== latestRequestRef.current) return;
                askedModel = await askModel();
                if (requestId !== latestRequestRef.current) return;
            }

            // No title the words start and, once it answers, no one is most
            // often a misspelling. Search what the server suggests instead and
            // say so; the field keeps what was typed, and so does the custom
            // slip. Anything the typed words did find stays, after the rest.
            if (!append && smart?.status !== "ready" && trimmedQuery.length >= SUGGESTION_MIN_QUERY_LENGTH && looksLikeAMiss(trimmedQuery, data.results || [])) {
                const people = await peopleSettled;
                if (requestId !== latestRequestRef.current) return;
                if (people.length === 0) {
                    const suggestion = await suggestTmdbQuery(trimmedQuery);
                    if (requestId !== latestRequestRef.current) return;
                    if (suggestion && suggestion.toLowerCase() !== trimmedQuery.toLowerCase()) {
                        peopleSettled = searchPeople(suggestion);
                        try {
                            const corrected = await searchTmdbMovies(suggestion, { page: 1 });
                            if (requestId !== latestRequestRef.current) return;
                            setResultsQuery({ query: suggestion, correctedFrom: trimmedQuery });
                            data = { ...corrected, results: appendUniqueMovies(corrected.results || [], data.results || []) };
                        } catch (error) {
                            // The search that was asked for did succeed; a
                            // suggestion that fails is only a suggestion not made.
                            if (requestId !== latestRequestRef.current) return;
                            console.warn("[MovieSearch] Suggested search failed", error);
                            peopleSettled = null;
                        }
                    }
                }
            }

            // Whatever its length, a search that still found no title and no
            // one goes to the model too: an empty result has nothing to lose,
            // and a short misspelling the retry cannot fix ("leanardo
            // decapiro") is exactly what it reads well.
            const foundNothing = (data.results || []).length === 0 && trimmedQuery.length >= SUGGESTION_MIN_QUERY_LENGTH;
            if (!append && !askedModel && foundNothing && peopleSettled && (await peopleSettled).length === 0) {
                if (requestId !== latestRequestRef.current) return;
                await askModel();
                if (requestId !== latestRequestRef.current) return;
            }

            if (peopleSettled) {
                await Promise.race([peopleSettled, new Promise((resolve) => setTimeout(resolve, PEOPLE_SETTLE_MS))]);
                if (requestId !== latestRequestRef.current) return;
            }

            if (!append) setSmartSearch(smart);

            const results = data.results || [];
            setSearchResults((current) => appendUniqueMovies(append ? current : [], results));
            if (!append) setHighlightedIndex(0);
            setSearchPage(Number(data.page) || page);
            setTotalPages(Number(data.totalPages) || (results.length > 0 ? page : 0));
            setTotalResults(Number(data.totalResults) || results.length);
            // Titles are on screen now; providers keep filling in behind them.
            if (append) setIsLoadingMore(false);
            else setIsSearching(false);
            await enrichProviders(results, requestId);
        } catch (error) {
            if (requestId !== latestRequestRef.current) return;
            console.error("Failed to fetch movies", error);
            const message = describeNetworkError(
              error,
              "Movie service is unavailable right now. Please try again."
            );
            if (append) setLoadMoreError(message);
            else {
                setSearchResults([]);
                setSearchFailure(message);
            }
        } finally {
            // A newer search owns the indicator, so only the latest one clears it.
            if (requestId === latestRequestRef.current) {
                if (append) setIsLoadingMore(false);
                else setIsSearching(false);
            }
        }
    }, [closePerson, enrichProviders, offerPeople, searchPeople]);

    // A person's movies get availability the way title results do: only the
    // rows on screen, a bounded batch at a time, and never the whole
    // filmography up front.
    const personMovies = discovery.visibleMovies;
    useEffect(() => {
        if (!discovery.person || personMovies.length === 0) return;
        const unchecked = personMovies.filter((movie) => !providersRef.current[movie.id]);
        if (unchecked.length > 0) enrichProviders(unchecked, latestRequestRef.current);
    }, [discovery.person, enrichProviders, personMovies]);

    const fetchMovieDetails = async (movieId) => {
        return getTmdbMovieDetails(movieId);
    };

    const buildDetailedMovie = async (movie) => {
        // Details and availability do not depend on each other, so neither
        // waits for the other: opening a movie or adding one costs one round
        // trip rather than two.
        const cachedProviderEntry = providersByMovieId[movie.id];
        const [details, providerData] = await Promise.all([
            fetchMovieDetails(movie.id),
            cachedProviderEntry?.status === "ready"
                ? cachedProviderEntry.data
                : fetchStreamingProviders(movie.id, { region: "US" }),
        ]);

        return {
            ...movie,
            ...details,
            streamingProviders: providerData.providers || [],
            streamingProviderLogos: providerData.providerLogos || {},
            streamingAvailability: providerData.availability || {},
            streamingWatchUrl: providerData.watchUrl || null,
            streamingProviderStatus: providerData.status || "ready",
            streamingRegion: providerData.region || "US",
            streamingFetchedAt: providerData.fetchedAt || null,
        };
    };

    const normalizeAddResult = (result) => {
        if (result?.ok === false) {
            return {
                ...result,
                ok: false,
                message: result.message || "Could not add this movie. Please try again.",
            };
        }
        if (result === false) {
            return { ok: false, message: "Could not add this movie. Please try again." };
        }
        return { ok: true, message: null };
    };

    const resetAfterSuccessfulAdd = () => {
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
        setSearchError(null);
        setSearchFailure(null);
        setVoiceError(null);
        setVoiceStatusMessage("");
        finalTranscriptRef.current = "";
        heardTranscriptRef.current = "";
        setVoiceTranscript("");
        suppressNextAutoSearchRef.current = false;
        setDetailActionError("");
        setDetailMovie(null);
        onDetailChange?.(false);
        latestRequestRef.current += 1;
        resetDiscovery();
        setResultsQuery(EMPTY_RESULTS_QUERY);
        setSmartSearch(null);
        setHighlightedPerson(null);
        setSearchTerm("");
        setSearchResults([]);
        setProvidersByMovieId({});
        setIsSearching(false);
        setIsLoadingMore(false);
        setLoadMoreError(null);
        setSearchPage(1);
        setTotalPages(0);
        setTotalResults(0);
        setHighlightedIndex(0);
        setCommentDraft("");
        setFocusRequest((request) => request + 1);
    };

    // Someone adding from a person's movies is often adding several, so a
    // successful add keeps the person, role and position and clears only the
    // add itself. Title results reset exactly as they always have.
    const finishSuccessfulAdd = () => {
        if (keepResultsAfterAdd) {
            setSearchError(null);
            setDetailActionError("");
            setDetailMovie(null);
            onDetailChange?.(false);
            setCommentDraft("");
            // A tap leaves the field alone: focusing it raises the on-screen
            // keyboard over the list someone is still adding from.
            if (lastInputRef.current !== "touch") {
                selectOnFocusRef.current = true;
                setFocusRequest((request) => request + 1);
            }
            return;
        }
        if (!discovery.person) {
            resetAfterSuccessfulAdd();
            return;
        }
        setSearchError(null);
        setDetailActionError("");
        setDetailMovie(null);
        onDetailChange?.(false);
        setCommentDraft("");
        setFocusRequest((request) => request + 1);
    };

    // The arrow keys and Enter live on the field, so a click that leaves focus
    // on a chip or tab -- or on nothing, once the chip it was on is gone --
    // leaves them doing nothing. What activated the control decides whether
    // focus goes back, not what kind of device this is: a tap never does,
    // because focusing the field raises the on-screen keyboard over the list
    // that was just opened.
    const activationPointerRef = useRef(null);
    const notePointer = (event) => {
        activationPointerRef.current = event.pointerType || "mouse";
    };
    const activatedBy = (event) => {
        const pointer = activationPointerRef.current;
        activationPointerRef.current = null;
        // A click with no pointer behind it is Enter or Space.
        if (!event || event.detail === 0) return "keyboard";
        return pointer || "mouse";
    };
    const returnFocusToField = () => setFocusRequest((request) => request + 1);

    const switchRole = (roleName) => {
        discovery.chooseRole(roleName);
        setHighlightedIndex(0);
        if (gridRef.current) gridRef.current.scrollTop = 0;
    };

    // A person's movies narrowed to the viewer's own services. Turned on, it
    // asks for the person's whole answer at once; a list filtered row by row
    // as providers trickle in would claim titles are missing that were only
    // not checked yet.
    const myServices = normalizeStreamingServices(userStreamingServices);
    const servicesFilterOn = discovery.servicesFilter === "loading" || discovery.servicesFilter === "ready";
    // The list stays usable while the answer loads, so a highlight moved in
    // the meantime would point at another movie, or none, once it narrows.
    useEffect(() => {
        if (discovery.servicesFilter === "ready") setHighlightedIndex(0);
    }, [discovery.servicesFilter]);
    const toggleServicesFilter = () => {
        if (servicesFilterOn) discovery.stopServicesFilter();
        else discovery.filterToServices(myServices);
        setHighlightedIndex(0);
        if (gridRef.current) gridRef.current.scrollTop = 0;
    };

    // There is no way back to the title results but the field: editing the
    // query leaves the person, and a control for the same thing only crowded
    // a header that has a phone's width to work with. The chip is gone once
    // the person opens, so focus goes back to the field unless it was tapped.
    const showPerson = (person, activation = "keyboard") => {
        if (activation !== "touch") returnFocusToField();
        setHighlightedPerson(null);
        setHighlightedIndex(0);
        setSearchError(null);
        openPerson(person);
        if (scrollRef.current) scrollRef.current.scrollTop = 0;
        if (gridRef.current) gridRef.current.scrollTop = 0;
    };

    useImperativeHandle(controllerRef, () => ({
        focusSearch: () => inputRef.current?.focus(),
        blurSearch: () => inputRef.current?.blur(),
        reset: resetAfterSuccessfulAdd,
        back: () => { setDetailMovie(null); setDetailActionError(""); setCommentDraft(""); onDetailChange?.(false); setFocusRequest((request) => request + 1); },
    }));

    const submitDraft = async (draft, detailed = false) => {
        if (onSubmitMovie) return onSubmitMovie({ ...draft, detailsLoaded: detailed });
        const hydrated = detailed || draft.isCustomEntry ? draft : await buildDetailedMovie(draft);
        return onAddMovie({ ...hydrated, note: draft.note });
    };

    // The bowl flow captures its destination before its controller hydrates.
    // Other consumers keep their existing hydrated-movie callback contract.
    const addMovie = async (movie) => {
        if (isAdding || submittingRef.current) return;
        // Already in the bowl: there is no + to press, and Enter opens the
        // movie instead of an add that would only be refused.
        if (getResultMark?.(movie)?.blocksAdd || justAddedIds?.has(movie?.id)) {
            await openDetails(movie);
            return;
        }
        submittingRef.current = true;
        setIsAdding(true);
        setAddingMovieId(movie?.id ?? null);
        try {
            const result = normalizeAddResult(await submitDraft(movie));
            if (!result.ok) {
                if (!onSubmitMovie) setSearchError(result.message);
                return;
            }
            onAdded?.(movie, gridRef.current?.querySelector(`[id="movie-option-${movie?.id}"] img`) || null);
            finishSuccessfulAdd();
        } catch (error) {
            console.error("Failed to fetch movie details", error);
            setSearchError(
              describeNetworkError(error, "Failed to load movie details. Please try again.")
            );
        } finally {
            submittingRef.current = false;
            setIsAdding(false);
            setAddingMovieId(null);
        }
    };

    const addCustomMovie = async () => {
        const customTitle = searchTerm.trim();
        if (!customTitle || isAdding || submittingRef.current) return;
        submittingRef.current = true;
        setIsAdding(true);

        try {
            const result = normalizeAddResult(
                await submitDraft(buildCustomMovie(customTitle), true)
            );
            if (!result.ok) {
                if (!onSubmitMovie) setSearchError(result.message);
                return;
            }
            resetAfterSuccessfulAdd();
        } catch (error) {
            console.error("Failed to add custom movie", error);
            setSearchError(
              describeNetworkError(error, "Failed to add custom entry. Please try again.")
            );
        } finally {
            submittingRef.current = false;
            setIsAdding(false);
        }
    };

    const undoAdd = async (movie) => {
        if (!onUndoAdd || undoingId !== null) return;
        setUndoingId(movie.id);
        try {
            await onUndoAdd(movie);
        } finally {
            setUndoingId(null);
        }
    };

    const openDetails = async (movie) => {
        try {
            const detailedMovie = await buildDetailedMovie(movie);
            setDetailActionError("");
            setDetailMovie(detailedMovie);
            onDetailChange?.(true);
        } catch (error) {
            console.error("Failed to open movie details", error);
            setSearchError(
              describeNetworkError(error, "Failed to open movie details. Please try again.")
            );
        }
    };

    // Handle keyboard navigation and selection
    // One highlight, whichever moved it last. A hover style of its own made the
    // row under the pointer and the row the arrow keys reached look selected at
    // once. Moving the pointer moves the highlight instead -- on mousemove, not
    // mouseenter, so rows scrolling under a pointer that is standing still do
    // not take it from the keys.
    const highlightFromPointer = (personIndex, movieIndex) => {
        if (personIndex === highlightedPerson && movieIndex === highlightedIndex) return;
        setHighlightedPerson(personIndex);
        setHighlightedIndex(movieIndex);
    };

    // People and then movies are one sequence for the arrow keys. The
    // highlight starts on the first movie, so a bare Enter adds it exactly as
    // it did before people existed; a person is only ever reached on purpose.
    const handleKeyDown = async (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") keyboardMovedRef.current = true;
        if (e.key === "ArrowDown") {
            e.preventDefault();
            if (highlightedPerson !== null) {
                if (highlightedPerson < visiblePeople.length - 1) {
                    setHighlightedPerson(highlightedPerson + 1);
                } else if (listMovies.length > 0) {
                    setHighlightedPerson(null);
                    setHighlightedIndex(0);
                }
            } else if (listMovies.length > 0) {
                setHighlightedIndex((prev) =>
                    prev < listMovies.length - 1 ? prev + 1 : prev
                );
            } else if (visiblePeople.length > 0) {
                setHighlightedPerson(0);
            }
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            if (highlightedPerson !== null) {
                if (highlightedPerson > 0) setHighlightedPerson(highlightedPerson - 1);
            } else if (listMovies.length > 0 && highlightedIndex > 0) {
                setHighlightedIndex(highlightedIndex - 1);
            } else if (visiblePeople.length > 0) {
                setHighlightedPerson(visiblePeople.length - 1);
            }
        } else if (e.key === "Enter") {
            if (isAdding) return;
            if (highlightedPerson !== null && visiblePeople[highlightedPerson]) {
                e.preventDefault();
                showPerson(visiblePeople[highlightedPerson]);
            } else if (listMovies.length > 0) {
                const selectedMovie = listMovies[highlightedIndex] || listMovies[0];
                await addMovie(selectedMovie);
            } else if (!discovery.person) {
                handleSearch(searchTerm);
            }
        }
    };

    // The highlight lives in the field, so the page does not scroll to it the
    // way it would to a focused element; without this, arrowing past the rows
    // in view moves a highlight nobody can see. Only an arrow press scrolls --
    // results landing must not move the page.
    const activeOptionId = highlightedPerson !== null && visiblePeople[highlightedPerson]
        ? `person-option-${visiblePeople[highlightedPerson].id}`
        : listMovies[highlightedIndex]
            ? `movie-option-${listMovies[highlightedIndex].id}`
            : null;
    useEffect(() => {
        if (!keyboardMovedRef.current || !activeOptionId) return;
        keyboardMovedRef.current = false;
        document.getElementById(activeOptionId)?.scrollIntoView?.({ block: "nearest" });
    }, [activeOptionId]);

    // Debounce search: wait 400ms after user stops typing before calling API
    useEffect(() => {
        if (!searchTerm.trim()) return;
        if (suppressNextAutoSearchRef.current) {
            suppressNextAutoSearchRef.current = false;
            return;
        }

        // Flag progress before the debounce so typing never looks like a dead end.
        setIsSearching(true);
        const timeoutId = setTimeout(() => {
            handleSearch(searchTerm);
        }, 400);

        return () => clearTimeout(timeoutId);
    }, [handleSearch, searchTerm]);

    useEffect(() => {
        inputRef.current?.focus();
    }, []);

    useEffect(() => {
        isMountedRef.current = true;
        const SpeechRecognitionCtor =
            typeof window !== "undefined"
                ? window.SpeechRecognition || window.webkitSpeechRecognition
                : null;

        if (!SpeechRecognitionCtor) {
            setIsVoiceSupported(false);
            recognitionRef.current = null;
            return () => {
                isMountedRef.current = false;
            };
        }

        setIsVoiceSupported(true);
        const recognition = new SpeechRecognitionCtor();
        recognition.lang = typeof navigator !== "undefined" && navigator.language ? navigator.language : "en-US";
        // Interim results are what let the field fill in as someone speaks.
        // Without them nothing appears until they stop, and there is no way to
        // tell whether they were heard at all.
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;

        recognition.onstart = () => {
            if (!isMountedRef.current) return;
            setVoiceError(null);
            setIsListening(true);
            setVoiceStatusMessage("Say a title or someone in it — pause to search.");
            finalTranscriptRef.current = "";
            heardTranscriptRef.current = "";
            setVoiceTranscript("");
        };

        recognition.onresult = (event) => {
            if (!isMountedRef.current) return;
            const results = Array.from(event.results || []);
            // Chrome splits what it hears into pieces that follow on from each
            // other, and a repeated word there is really said: "La" then "La
            // Land" is La La Land. Safari -- every iPhone browser -- can
            // instead restate the whole phrase in each new piece, or repeat
            // one, so plain joining said every word many times over. Only
            // there does a piece that repeats what came before replace or join
            // it rather than add to it. Either way a title is never longer
            // than a search the server takes.
            const restatesPieces = typeof navigator !== "undefined"
                && /^Apple/.test(navigator.vendor || "");
            const joinTranscripts = (list) => list
                .map((result) => (result?.[0]?.transcript || "").replace(/\s+/g, " ").trim())
                .filter(Boolean)
                .reduce((heard, piece) => {
                    if (!heard) return piece;
                    if (restatesPieces) {
                        const said = heard.toLowerCase();
                        const next = piece.toLowerCase();
                        if (next.startsWith(said)) return piece;
                        if (said.endsWith(next)) return heard;
                    }
                    return `${heard} ${piece}`;
                }, "")
                .slice(0, MAX_VOICE_TRANSCRIPT_LENGTH)
                .trim();
            const finalTranscript = joinTranscripts(results.filter((result) => result?.isFinal));
            const heardTranscript = joinTranscripts(results);

            if (finalTranscript) finalTranscriptRef.current = finalTranscript;
            heardTranscriptRef.current = heardTranscript;
            setVoiceTranscript(heardTranscript);
        };

        recognition.onerror = (event) => {
            if (!isMountedRef.current) return;
            const errorCode = String(event?.error || "");
            if (errorCode === "aborted") return;
            // Browsers follow an error with onend, but the field is read-only
            // while listening, so it must not depend on that to be typable again.
            setIsListening(false);
            setVoiceTranscript("");
            finalTranscriptRef.current = "";
            heardTranscriptRef.current = "";
            if (errorCode === "not-allowed" || errorCode === "service-not-allowed") {
                setVoiceError("Microphone access was blocked. You can still type your search.");
                return;
            }
            setVoiceError("Voice input is unavailable right now. You can still type your search.");
        };

        recognition.onend = () => {
            if (!isMountedRef.current) return;
            setIsListening(false);
            setVoiceTranscript("");
            // A recognizer that stops mid-word can end without marking its last
            // words final -- "Star" final, "Wars" still interim. What it had
            // heard is still what the person said, so it wins whenever it
            // carries the final words forward rather than contradicting them.
            const finalTranscript = finalTranscriptRef.current.trim();
            const heardTranscript = heardTranscriptRef.current.trim();
            // Case-blind, because a restated piece can change the case of
            // the words it carries forward ("The" final, "the Royal" heard).
            const transcript = heardTranscript.toLowerCase().startsWith(finalTranscript.toLowerCase())
                ? heardTranscript
                : finalTranscript || heardTranscript;
            finalTranscriptRef.current = "";
            heardTranscriptRef.current = "";
            if (transcript) {
                suppressNextAutoSearchRef.current = true;
                latestRequestRef.current += 1;
                setSearchTerm(transcript);
                setSearchResults([]);
                setProvidersByMovieId({});
                setHighlightedIndex(0);
                setHighlightedPerson(null);
                setSearchError(null);
                setSearchFailure(null);
                setLoadMoreError(null);
                setSearchPage(1);
                setTotalPages(0);
                setTotalResults(0);
                // The transcript is in the field and the spinner says it is
                // searching; a line repeating both outlived the search.
                setVoiceStatusMessage("");
                handleSearch(transcript);
            } else {
                setVoiceStatusMessage("");
            }
        };

        recognitionRef.current = recognition;

        return () => {
            isMountedRef.current = false;
            recognition.onstart = null;
            recognition.onresult = null;
            recognition.onerror = null;
            recognition.onend = null;
            recognition.stop();
            recognitionRef.current = null;
        };
    }, [handleSearch]);

    const toggleVoiceInput = () => {
        if (!recognitionRef.current) return;

        if (isListening) {
            stopRecognition();
            return;
        }

        setVoiceError(null);
        setVoiceStatusMessage("");
        try {
            recognitionRef.current.start();
        } catch (error) {
            console.error("Failed to start voice input", error);
            setVoiceError("Voice input is unavailable right now. You can still type your search.");
            setIsListening(false);
        }
    };

    // Render search UI and list of results
    return (
        <div className={inlineDetails ? "bowl-add-search" : "mt-2"}
            onPointerDownCapture={(event) => { lastInputRef.current = event.pointerType || "mouse"; }}
            onKeyDownCapture={() => { lastInputRef.current = "keyboard"; }}>
          <div className={inlineDetails ? "bowl-add-search-form" : undefined} hidden={inlineDetails && Boolean(detailMovie)}>
            <div className="sticky top-0 z-10 -mx-1 bg-slate-900/95 px-1 pb-3 backdrop-blur">
                {searchHeader}
                <div className="relative">
                    {/* The leading icon is the field's state: a magnifier to search,
                        sound bars while it is listening. */}
                    <span className="pointer-events-none absolute left-3.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center" aria-hidden="true">
                        {isListening ? (
                            <span className="flex h-5 items-center gap-[3px]" data-testid="voice-wave">
                                {[0, 1, 2, 3].map((bar) => (
                                    <span key={bar} className="voice-wave-bar" style={{ animationDelay: `${bar * 0.12}s` }} />
                                ))}
                            </span>
                        ) : smartSearch ? (
                            // A sparkle when the model read this search; struck
                            // through and dim when it should have and could not.
                            <span className="relative flex h-5 w-5 items-center justify-center" data-testid={`smart-search-${smartSearch.status}`}>
                                <svg viewBox="0 0 24 24" className={`h-[18px] w-[18px] ${smartSearch.status === "ready" ? "text-amber-300" : "text-slate-600"}`} fill="currentColor">
                                    <path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9z" />
                                    <path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z" />
                                </svg>
                                {smartSearch.status === "unavailable" && (
                                    <span className="absolute left-1/2 top-1/2 h-0.5 w-[22px] -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded-full bg-slate-400 ring-[1.5px] ring-slate-900" />
                                )}
                            </span>
                        ) : (
                            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                                <circle cx="11" cy="11" r="7" />
                                <path d="M20 20l-3.5-3.5" />
                            </svg>
                        )}
                    </span>
                    <input
                        ref={inputRef}
                        disabled={disabled}
                        autoFocus={autoFocusSearch}
                        id="movie-search-input"
                        name="movie_search"
                        type="text"
                        value={isListening ? voiceTranscript : searchTerm}
                        readOnly={isListening}
                        placeholder={isListening ? "Listening…" : "Movie, actor or director"}
                        className={`input-field w-full pl-10 ${isVoiceSupported ? "pr-[5.5rem]" : "pr-10"} ${isListening ? "border-rose-500 bg-rose-950/30 ring-2 ring-rose-500/20" : ""}`}
                        onFocus={onSearchFocus}
                        onChange={(e) => {
                            const value = e.target.value;
                            latestRequestRef.current += 1;
                            setSearchTerm(value);
                            onDraftChange?.();
                            setVoiceError(null);
                            setVoiceStatusMessage("");
                            setSearchResults([]);
                            setProvidersByMovieId({});
                            setIsLoadingMore(false);
                            setLoadMoreError(null);
                            setSearchPage(1);
                            setTotalPages(0);
                            setTotalResults(0);
                            setHighlightedIndex(0);
                            setHighlightedPerson(null);
                            // Typing always searches, even if the last voice
                            // transcript left the auto-search suppressed: that
                            // flag is only cleared by a change, and a transcript
                            // matching the field makes none.
                            suppressNextAutoSearchRef.current = false;
                            keyboardMovedRef.current = false;
                            clearPeople();
                            closePerson();
                            if (!value.trim()) setIsSearching(false);
                            setSearchError(null);
                            setSearchFailure(null);
                            setSmartSearch(null);
                        }}
                        onKeyDown={handleKeyDown}
                        aria-activedescendant={activeOptionId || undefined}
                        role="combobox"
                        aria-expanded={listMovies.length > 0 || visiblePeople.length > 0}
                        aria-haspopup="grid"
                        aria-controls="movie-search-listbox"
                    />
                    {isSearching && !isListening && (
                        // The wrapper centres it: animate-spin sets its own
                        // transform, which would cancel a translate on the same box.
                        <span
                            className={`pointer-events-none absolute top-1/2 flex h-4 w-4 -translate-y-1/2 ${isVoiceSupported ? "right-12" : "right-3.5"}`}
                            aria-hidden="true"
                            data-testid="search-spinner"
                        >
                            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-rose-400" />
                        </span>
                    )}
                    {isVoiceSupported && (
                        // Inside the field, so listening changes the field itself
                        // rather than adding a second control beside it.
                        <button
                            type="button"
                            disabled={disabled}
                            onClick={toggleVoiceInput}
                            className={`absolute right-1 top-1/2 flex h-9 min-w-9 -translate-y-1/2 items-center justify-center rounded-lg px-2 text-sm font-semibold transition ${isListening ? "bg-rose-500/25 text-rose-100 hover:bg-rose-500/35" : "text-slate-400 hover:bg-slate-800/70 hover:text-slate-200"}`}
                            aria-label={isListening ? "Stop voice input" : "Start voice input"}
                            aria-pressed={isListening}
                        >
                            {isListening ? (
                                <span aria-hidden="true">Done</span>
                            ) : (
                                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 1 1-6 0V6a3 3 0 0 1 3-3Z" />
                                    <path d="M19 11a7 7 0 0 1-14 0" />
                                    <path d="M12 18v3" />
                                </svg>
                            )}
                        </button>
                    )}
                </div>
                {isListening ? (
                    <p className="mt-2 text-sm text-rose-300" role="status">
                        {voiceStatusMessage || "Listening… tap Done to stop."}
                    </p>
                ) : isSearching ? (
                    // The spinner is in the field, so this line is for screen
                    // readers only: a visible one pushed the results down.
                    <p className="sr-only" role="status">Searching movies…</p>
                ) : personView ? (
                    <p className="sr-only" role="status">
                        {discovery.credits.status === "loading"
                            ? `Loading ${possessive(personView.name)} movies…`
                            : discovery.credits.status === "ready"
                                ? `${possessive(personView.name)} movies: ${listMovies.length} of ${discovery.totalMovies} below — tap a movie for details, or + to add it.`
                                : ""}
                    </p>
                ) : searchResults.length > 0 || visiblePeople.length > 0 ? (
                    <p className="sr-only" role="status">
                        {visiblePeople.length > 0 &&
                            `${visiblePeople.length} ${visiblePeople.length === 1 ? "person" : "people"} and `}
                        {totalResults > searchResults.length
                            ? `${searchResults.length} of ${totalResults} results below`
                            : `${searchResults.length} ${searchResults.length === 1 ? "result" : "results"} below`}
                        {" — tap a movie for details, or + to add it."}
                    </p>
                ) : !inlineDetails && isVoiceSupported && !voiceStatusMessage && !voiceError ? (
                    <p className="mt-2 text-sm text-slate-400">Say a title or someone in it, or type to search.</p>
                ) : null}
                {!isListening && smartSearch?.status === "unavailable" && (
                    <p className="mt-2 text-sm text-slate-400" role="status">Smart search is resting. Try a title or a name.</p>
                )}
                {voiceError && (
                    <div className="mt-2 rounded-lg border border-rose-900/60 bg-rose-950/50 px-3 py-2 text-sm text-rose-300">
                        {voiceError}
                    </div>
                )}
                {feedback}
            </div>

            {/* Dragging the results is done with typing, as in a native app:
                the on-screen keyboard otherwise stays up over half of them.
                Only a touch drag does it, so a mouse or keyboard never loses
                the field. */}
            <div ref={scrollRef} className={inlineDetails ? "bowl-add-scroll" : undefined} hidden={hideResults || Boolean(alternateBody)}
                onTouchMove={() => {
                    if (document.activeElement === inputRef.current) inputRef.current?.blur();
                }}>
            {!personView && !isSearching && resultsQuery.correctedFrom && resultsQuery.correctedFrom === searchTerm.trim() && (
                <p className="mt-2 text-sm text-slate-400" role="status">
                    No matches for &ldquo;{resultsQuery.correctedFrom}&rdquo;. Showing results for{" "}
                    <span className="font-semibold text-slate-200">&ldquo;{resultsQuery.query}&rdquo;</span>.
                </p>
            )}
            {/* A grid, not a listbox: each result has two actions -- the row
                opens Details and + adds -- and a listbox option cannot hold
                two independently focusable buttons. The arrow keys still move
                a highlight from the field, and Enter still adds it. */}
            {personView && (
                // One line: whose movies these are, and -- only for someone
                // credited in both roles -- which role, as a compact switch.
                // On a phone the controls drop to their own line rather than
                // squeezing the name down to an initial.
                <div className="mt-2 flex min-h-9 flex-wrap items-center justify-between gap-2">
                    <p className="w-full min-w-0 truncate font-semibold text-slate-100 sm:w-auto sm:flex-1">
                        {possessive(personView.name)} movies
                    </p>
                    <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:flex-shrink-0">
                    {myServices.length > 0 && discovery.credits.status === "ready" ? (
                        // The viewer's own logos are the label: grey when off,
                        // lit with a check when the list is only theirs.
                        <button
                            type="button"
                            aria-pressed={servicesFilterOn}
                            aria-controls="movie-search-listbox"
                            aria-label={`Only movies on ${myServices.join(", ")}`}
                            aria-busy={discovery.servicesFilter === "loading"}
                            data-testid="person-services-filter"
                            onPointerDown={notePointer}
                            onClick={(event) => {
                                const activation = activatedBy(event);
                                toggleServicesFilter();
                                if (activation === "mouse" || activation === "pen") returnFocusToField();
                            }}
                            onKeyDown={(event) => {
                                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                                    event.preventDefault();
                                    inputRef.current?.focus();
                                }
                            }}
                            className={`flex min-h-9 items-center gap-1 rounded-full border p-0.5 pr-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 ${
                                servicesFilterOn
                                    ? "border-emerald-400/80 bg-emerald-500/15"
                                    : "border-slate-700 hover:border-slate-500"
                            }`}
                        >
                            <span className={`flex items-center pl-0.5 transition ${servicesFilterOn ? "" : "opacity-55 grayscale"} ${discovery.servicesFilter === "loading" ? "animate-pulse" : ""}`}>
                                {myServices.slice(0, 3).map((service, index) => (
                                    <span key={service} className={index > 0 ? "-ml-2" : ""}>
                                        <ServiceLogo service={service} className="h-7 w-7 rounded-lg" />
                                    </span>
                                ))}
                            </span>
                            {myServices.length > 3 && (
                                <span className="text-xs font-semibold text-slate-300" aria-hidden="true">+{myServices.length - 3}</span>
                            )}
                            {servicesFilterOn && (
                                <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M3.5 8.5l3 3 6-7" />
                                </svg>
                            )}
                        </button>
                    ) : <span />}
                    {discovery.roles.length > 1 && (
                        <div role="tablist" aria-label="Role" className="flex flex-shrink-0 rounded-full border border-slate-700 p-0.5">
                            {discovery.roles.map((roleName) => (
                                <button
                                    key={roleName}
                                    type="button"
                                    role="tab"
                                    aria-selected={discovery.role === roleName}
                                    aria-controls="movie-search-listbox"
                                    tabIndex={discovery.role === roleName ? 0 : -1}
                                    onPointerDown={notePointer}
                                    onClick={(event) => {
                                        const activation = activatedBy(event);
                                        switchRole(roleName);
                                        // A tab chosen from the keyboard keeps focus, so its
                                        // own arrow keys go on working; a clicked one hands
                                        // focus back to the field.
                                        if (activation === "mouse" || activation === "pen") returnFocusToField();
                                    }}
                                    onKeyDown={(event) => {
                                        // Left and right move between the roles, as tabs do;
                                        // up and down leave the switch for the list, so a
                                        // D-pad that lands here is never stuck on it.
                                        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                                            event.preventDefault();
                                            const other = discovery.roles.find((name) => name !== roleName);
                                            if (!other) return;
                                            switchRole(other);
                                            event.currentTarget.parentElement
                                                ?.querySelector(`[data-role="${other}"]`)?.focus();
                                        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                                            event.preventDefault();
                                            inputRef.current?.focus();
                                        }
                                    }}
                                    data-role={roleName}
                                    className={`min-h-8 rounded-full px-3 text-xs font-semibold transition ${discovery.role === roleName ? "bg-rose-600/25 text-rose-100" : "text-slate-400 hover:text-slate-200"}`}
                                >
                                    {roleName === "acting" ? "Acting" : "Directing"}
                                </button>
                            ))}
                        </div>
                    )}
                    </div>
                </div>
            )}
            <div
                ref={gridRef}
                id="movie-search-listbox"
                role="grid"
                className="mt-2 space-y-1.5 sm:max-h-[60vh] sm:overflow-y-auto sm:pr-1"
                aria-label={personView ? `${possessive(personView.name)} movies` : "Search results"}
            >
                {visiblePeople.length > 0 && (
                    // People are navigation, never slips: a chip opens their
                    // movies and has no add action of its own.
                    <div role="row" aria-label="People" className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible">
                        {visiblePeople.map((person, index) => {
                            const profileUrl = getProfileUrl(person);
                            return (
                                <div
                                    key={person.id}
                                    id={`person-option-${person.id}`}
                                    role="gridcell"
                                    aria-selected={highlightedPerson === index}
                                    onMouseMove={() => highlightFromPointer(index, highlightedIndex)}
                                    className="flex-shrink-0"
                                >
                                    <button
                                        type="button"
                                        onPointerDown={notePointer}
                                        onClick={(event) => showPerson(person, activatedBy(event))}
                                        disabled={isAdding}
                                        aria-label={`Show ${possessive(person.name)} movies`}
                                        aria-describedby={person.knownFor?.length ? `person-known-${person.id}` : undefined}
                                        className={`flex min-h-11 max-w-[16rem] items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 ${highlightedPerson === index ? "border-rose-500/70 bg-slate-800/90" : "border-slate-700/70 bg-slate-950/35"}`}
                                    >
                                        {profileUrl ? (
                                            <img src={profileUrl} alt="" className="h-9 w-9 flex-shrink-0 rounded-full object-cover" />
                                        ) : (
                                            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-slate-700 text-sm font-semibold text-slate-200" aria-hidden="true">
                                                {person.name?.charAt(0) || "?"}
                                            </span>
                                        )}
                                        <span className="flex min-w-0 flex-col">
                                            <span className="truncate text-sm font-semibold text-slate-100">{person.name}</span>
                                            {person.knownFor?.length > 0 && (
                                                <span id={`person-known-${person.id}`} className="truncate text-xs italic text-slate-400">
                                                    {person.knownFor.join(", ")}
                                                </span>
                                            )}
                                        </span>
                                    </button>
                                </div>
                            );
                        })}
                    </div>
                )}
                {listMovies.map((movie, index) => {
                    const releaseLabel = getSearchReleaseLabel(movie);
                    const identityLabel = getMovieIdentityLabel(movie);
                    const characterLabel = personView && discovery.role === "acting" && movie.characters?.length
                        ? `as ${movie.characters.join(" / ")}`
                        : null;
                    const metaLabel = [releaseLabel, identityLabel, characterLabel].filter(Boolean).join(" · ");
                    const availability = describeResultAvailability(
                        providersByMovieId[movie.id],
                        userStreamingServices,
                        isMovieOwned(movie.id)
                    );
                    const isAddingThis = isSubmitting && addingMovieId === movie.id;
                    const fresh = Boolean(justAddedIds?.has(movie.id));
                    const mark = getResultMark?.(movie) || null;
                    // Dimmed means it was there before; what was just added
                    // stays bright, so the two never read alike.
                    const inBowl = mark?.kind === "in_bowl" && !fresh;

                    return (
                        <div
                            id={`movie-option-${movie.id}`}
                            key={movie.id}
                            role="row"
                            aria-selected={highlightedPerson === null && index === highlightedIndex}
                            onMouseMove={() => highlightFromPointer(null, index)}
                            className={`${fresh ? "search-row-added " : ""}flex items-center gap-2 rounded-2xl border border-slate-700/70 p-2 transition ${
                                highlightedPerson === null && index === highlightedIndex ? "bg-slate-800/90 ring-1 ring-rose-800/40" : "bg-slate-950/35"
                            }`}
                        >
                            <div role="gridcell" className="min-w-0 flex-1">
                                <button
                                    type="button"
                                    onClick={async () => {
                                        await openDetails(movie);
                                    }}
                                    className="flex w-full min-w-0 items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
                                    aria-label={`Details for ${movie.title}`}
                                    aria-describedby={`movie-meta-${movie.id}`}
                                    disabled={isAdding}
                                >
                                    <span className="relative flex-shrink-0">
                                        <img
                                            src={getPosterUrl(movie)}
                                            alt=""
                                            className={`h-[66px] w-11 rounded-lg object-cover shadow-md shadow-black/30 ${inBowl ? "opacity-45 saturate-50" : ""}`}
                                        />
                                        {mark?.kind === "watched" && (
                                            <span className="search-watched-stub" aria-hidden="true">{formatWatchedStub(mark.watchedOn)}</span>
                                        )}
                                    </span>
                                    <span className="flex min-w-0 flex-col gap-px">
                                        <span className={`font-semibold leading-snug ${inBowl ? "text-slate-400" : "text-slate-100"}`}>{movie.title}</span>
                                        <span id={`movie-meta-${movie.id}`} className="flex min-w-0 flex-col gap-px">
                                            {metaLabel && (
                                                <span className="truncate text-sm text-slate-400">{metaLabel}</span>
                                            )}
                                            {mark?.kind === "watched" && (
                                                <span className="sr-only">Watched {formatWatchedSpoken(mark.watchedOn)}</span>
                                            )}
                                            {mark?.kind === "other_bowl" && (
                                                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-amber-200/90">
                                                    <img src={bowlImage} alt="" className="h-3.5 w-3.5 flex-shrink-0 object-contain" />
                                                    <span className="sr-only">In </span>
                                                    <span className="truncate">{mark.bowl.name}</span>
                                                </span>
                                            )}
                                            {availability?.tone === "loading" && (
                                                <span className="mt-1 block">
                                                    <span className="skeleton-block block h-2.5 w-24 rounded" aria-hidden="true" />
                                                    <span className="sr-only">Checking availability</span>
                                                </span>
                                            )}
                                            {availability?.tone === "mine" && (
                                                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-emerald-300">
                                                    <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                                                    <span className="truncate">{availability.text}</span>
                                                </span>
                                            )}
                                            {availability?.tone === "quiet" && (
                                                <span className="mt-0.5 truncate text-xs text-slate-500">{availability.text}</span>
                                            )}
                                        </span>
                                    </span>
                                </button>
                                {(availability?.tone === "mine" || !providersByMovieId[movie.id]) && (
                                    <div className="ml-14">
                                        <DepartureNotice
                                            tmdbId={movie.id}
                                            providers={providersByMovieId[movie.id]?.data?.providers ?? null}
                                            userStreamingServices={userStreamingServices}
                                        />
                                    </div>
                                )}
                            </div>
                            <div role="gridcell" className="flex-shrink-0">
                                {fresh && onUndoAdd ? (
                                    <button
                                        type="button"
                                        className="search-in-bowl search-added"
                                        onClick={() => undoAdd(movie)}
                                        aria-label={`Undo adding ${movie.title}`}
                                        disabled={undoingId !== null || isAdding}
                                    >
                                        <img src={bowlImage} alt="" />
                                        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
                                    </button>
                                ) : fresh ? (
                                    <span className="search-in-bowl search-added" role="img" aria-label={`${movie.title} added`}>
                                        <img src={bowlImage} alt="" />
                                        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
                                    </span>
                                ) : mark?.blocksAdd ? (
                                    <span className="search-in-bowl" role="img" aria-label={`${movie.title} is already in ${mark.bowl?.name || "this bowl"}`}>
                                        <img src={bowlImage} alt="" />
                                        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" /></svg>
                                    </span>
                                ) : (
                                <button
                                    type="button"
                                    onClick={async () => {
                                        await addMovie(movie);
                                    }}
                                    className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/55 bg-rose-600/15 text-2xl font-medium leading-none text-rose-100 transition hover:bg-rose-600/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 disabled:opacity-45"
                                    aria-label={isAddingThis ? `Adding ${movie.title}` : `Add ${movie.title}`}
                                    disabled={isAdding}
                                >
                                    {isAddingThis ? (
                                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-600 border-t-rose-400" aria-hidden="true" />
                                    ) : (
                                        <span aria-hidden="true">+</span>
                                    )}
                                </button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            {personView && discovery.credits.status === "ready" && listMovies.length < discovery.totalMovies && (
                <div className="mt-4 flex justify-center">
                    <button type="button" className="btn btn-secondary" disabled={isAdding} onClick={discovery.showMore}>
                        Show more movies
                    </button>
                </div>
            )}
            {personView && discovery.credits.status === "ready" && discovery.totalMovies === 0 && discovery.servicesFilter !== "ready" && (
                <p className="mt-2 text-sm text-slate-400">
                    No feature films found for {personView.name}.
                </p>
            )}
            {personView && discovery.credits.status === "ready" && discovery.totalMovies === 0 && discovery.servicesFilter === "ready" && (
                <div className="mt-2 flex items-center justify-between gap-3">
                    <p className="text-sm text-slate-400">None on your services.</p>
                    <button type="button" className="btn btn-secondary px-4 py-2 text-sm" onClick={toggleServicesFilter}>
                        Show all
                    </button>
                </div>
            )}
            {personView && discovery.servicesFilter === "failed" && (
                <p className="mt-2 text-sm text-rose-300" role="alert">
                    {"Couldn\u2019t check your services."}
                </p>
            )}
            {personView && discovery.credits.status === "failed" && (
                <div className="mt-2 flex flex-col gap-2.5 rounded-2xl border border-rose-900/70 bg-rose-950/45 p-3.5" role="alert">
                    <p className="font-semibold text-rose-100">Couldn&apos;t load {possessive(personView.name)} movies</p>
                    <button type="button" className="btn btn-secondary self-start px-4 py-2 text-sm" onClick={discovery.retryCredits}>
                        Try again
                    </button>
                </div>
            )}
            {!personView && searchResults.length > 0 && searchPage < totalPages && (
                <div className="mt-4 flex flex-col items-center gap-2">
                    <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={isLoadingMore || isAdding}
                        onClick={() => handleSearch(resultsQuery.query || searchTerm, {
                            page: searchPage + 1,
                            append: true,
                        })}
                    >
                        {isLoadingMore ? "Loading more…" : "Load more movies"}
                    </button>
                    {loadMoreError && (
                        <p className="text-center text-sm text-rose-300" role="alert">
                            {loadMoreError} Your current results are still here.
                        </p>
                    )}
                </div>
            )}
            {((isSearching && searchResults.length === 0 && !personView) || (personView && discovery.credits.status === "loading")) && (
              // The same height as a real row, so nothing moves when results land.
              <div className="mt-2 space-y-1.5" aria-hidden="true" data-testid="search-skeleton">
                {[0, 1, 2, 3].map((placeholder) => (
                  <div
                    key={placeholder}
                    className="flex items-center gap-3 rounded-2xl border border-slate-800/80 bg-slate-950/35 p-2"
                  >
                    <div className="skeleton-block h-[66px] w-11 flex-shrink-0 rounded-lg" />
                    <div className="flex-1 space-y-2">
                      <div className="skeleton-block h-3 w-3/5 rounded" />
                      <div className="skeleton-block h-2.5 w-1/5 rounded" />
                      <div className="skeleton-block h-2.5 w-2/5 rounded" />
                    </div>
                    <div className="h-11 w-11 flex-shrink-0 rounded-xl bg-slate-800/70" />
                  </div>
                ))}
              </div>
            )}
            {searchError && (
              <div
                className="mt-2 rounded-lg border border-rose-900/60 bg-rose-950/50 px-3 py-2 text-sm text-rose-300"
                role="alert"
              >
                {searchError}
              </div>
            )}
            {searchFailure && !isSearching && !personView && (
              <div
                className="mt-2 flex flex-col gap-2.5 rounded-2xl border border-rose-900/70 bg-rose-950/45 p-3.5"
                role="alert"
              >
                <div>
                  {/* The line below says whether it is the connection or the
                      service; the heading must not blame either. */}
                  <p className="font-semibold text-rose-100">Couldn&apos;t search right now</p>
                  <p className="mt-0.5 text-sm text-rose-300">
                    <span>{searchFailure}</span> <span>Your search is still here.</span>
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary self-start px-4 py-2 text-sm"
                  onClick={() => handleSearch(searchTerm)}
                  disabled={isAdding}
                >
                  Try again
                </button>
              </div>
            )}
            {!personView && !searchFailure && !isSearching && searchTerm.trim() && searchResults.length === 0 && visiblePeople.length === 0 && (
              // Nothing matched, so the custom slip becomes the main action,
              // drawn as the paper it will be in the bowl. It stays beside an
              // add error, which is the only way to retry that add.
              <div className="mt-2 flex flex-col gap-3.5 px-0.5 py-2">
                <div>
                  <p className="font-semibold text-slate-100">
                    No movie or person matches &ldquo;{searchTerm.trim()}&rdquo;
                  </p>
                  <p className="mt-0.5 text-sm text-slate-400">
                    Check the spelling, or put it in as your own slip &mdash; titles and categories both work.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addCustomMovie}
                  className="flex max-w-full flex-col items-start gap-1.5 self-start rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
                  disabled={isAdding}
                  aria-label={isSubmitting ? "Adding…" : `Add "${searchTerm.trim()}"`}
                >
                  <span className="search-custom-slip" aria-hidden="true">{searchTerm.trim()}</span>
                  <span className="pl-0.5 text-sm font-bold text-rose-300" aria-hidden="true">
                    {isSubmitting ? "Adding…" : "Add it as a custom slip"}
                  </span>
                </button>
              </div>
            )}
            {/* A name that matched people and no titles still gets the slip:
                "something with Tom Hanks" is a slip people really make. It is
                never offered from a person's movies, so choosing a person can
                never leave a slip with their name on it. */}
            {!personView && searchTerm.trim() && !isSearching && (searchResults.length > 0 || searchFailure || visiblePeople.length > 0) && (
              <button
                type="button"
                onClick={addCustomMovie}
                className="mt-3 flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-dashed border-slate-700 px-3.5 text-left text-sm text-slate-400 transition hover:border-slate-600 hover:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70 disabled:opacity-45"
                disabled={isAdding}
                aria-label={isSubmitting ? "Adding…" : `Add "${searchTerm.trim()}"`}
              >
                <span aria-hidden="true">
                  {isSubmitting ? "Adding…" : <>Not here? Add &ldquo;{searchTerm.trim()}&rdquo; as a custom slip</>}
                </span>
                <span className="font-bold text-rose-300" aria-hidden="true">+</span>
              </button>
            )}

            {searchFooter}
            </div>
            {!hideResults && alternateBody && <div className="bowl-add-scroll">{alternateBody}</div>}
          </div>
            {detailMovie && (() => {
              const detailMark = getResultMark?.(detailMovie) || null;
              return (
              <AddMovieModal
                inline={inlineDetails}
                inlineBackLabel={personView ? `Back to ${possessive(personView.name)} movies` : "Back to search"}
                movie={detailMovie}
                userStreamingServices={userStreamingServices}
                detailPrimaryActionLabel={detailActionLabel}
                detailPrimaryActionError={detailActionError}
                detailPrimaryActionNote={detailMark?.blocksAdd ? (
                  <span className="flex items-center gap-2 text-slate-300">
                    <span className="search-in-bowl" aria-hidden="true">
                      <img src={bowlImage} alt="" />
                      <svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" /></svg>
                    </span>
                    <span><span className="sr-only">Already in </span>{detailMark.bowl?.name || "this bowl"}</span>
                  </span>
                ) : null}
                detailPrimaryActionFields={includeComment && !detailMark?.blocksAdd ? (
                  <label className="block text-sm font-medium text-slate-200">
                    Comment (optional)
                    <textarea
                      disabled={isAdding}
                      name="movie_comment"
                      className="input-field mt-1.5 min-h-20 resize-y"
                      value={commentDraft}
                      maxLength={MAX_MOVIE_NOTE_LENGTH}
                      placeholder="Recommended by Tim at dinner…"
                      onChange={(event) => setCommentDraft(event.target.value)}
                    />
                    <span className="mt-1 flex items-start justify-between gap-3 text-xs font-normal text-slate-400">
                      <span>Why this movie belongs in the bowl.</span>
                      <span
                        className="shrink-0"
                        aria-label={`${commentDraft.length} of ${MAX_MOVIE_NOTE_LENGTH} characters`}
                      >
                        {commentDraft.length}/{MAX_MOVIE_NOTE_LENGTH}
                      </span>
                    </span>
                  </label>
                ) : null}
                isDetailPrimaryActionLoading={isSubmitting}
                isDetailPrimaryActionDisabled={disabled}
                onDetailPrimaryAction={detailMark?.blocksAdd ? null : async (selectedMovie) => {
                  if (isAdding || submittingRef.current) return;
                  submittingRef.current = true;
                  setIsAdding(true);
                  setDetailActionError("");
                  try {
                    const result = normalizeAddResult(
                      await submitDraft(attachCurrentComment(selectedMovie), true)
                    );
                    if (!result.ok) {
                      if (!onSubmitMovie) setDetailActionError(result.message);
                      return;
                    }
                    finishSuccessfulAdd();
                  } finally {
                    submittingRef.current = false;
                    setIsAdding(false);
                  }
                }}
                onClose={() => {
                  setDetailActionError("");
                  setCommentDraft("");
                  setDetailMovie(null);
                  onDetailChange?.(false);
                  setFocusRequest((request) => request + 1);
                }}
              />
              );
            })()}
        </div>
    );
}
