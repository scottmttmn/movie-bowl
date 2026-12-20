import { useEffect, useMemo, useRef, useState } from "react";
import useModalFocus from "../hooks/useModalFocus";
import { ThumbGlyph } from "./MovieThumbs";
import { ImportGlyph } from "./WatchHistoryMoreMenu";
import {
  matchRowsToTmdb,
  readImportFile,
  readTable,
  reportUnreadableImport,
  saveImportedEntries,
  withMovieDetails,
} from "../lib/watchHistoryImport";
import { isAlreadyInHistory, toImportEntry } from "../utils/watchHistoryImport";
import { getPosterUrl } from "../utils/getPosterUrl";

// Where each app keeps its export. Tapping a chip shows the path; the file
// itself is recognized by its columns, so choosing a chip is never required.
const SOURCES = [
  { id: "letterboxd", name: "Letterboxd", how: "letterboxd.com › Settings › Data › Export your data" },
  { id: "imdb", name: "IMDb", how: "imdb.com › Your ratings › Export" },
  { id: "moviebowl", name: "Movie Bowl", how: "Watch History › ⋯ › Export" },
  { id: "csv", name: "Any CSV", how: "A spreadsheet with a title and a date for each movie" },
];

const FAILURES = {
  unreadable: "Couldn't read that file.",
  watchlist: "That's a watchlist. Choose the file of what you watched.",
  empty: "No movies in that file.",
  too_big: "That file is too big to be a watch history.",
};

const RATING_BANDS = [
  ["½–★½", -2],
  ["★★–★★½", -1],
  ["★★★–★★★½", 1],
  ["★★★★+", 2],
];

function entryKey(entry) {
  return `${entry.tmdb_id || String(entry.title).trim().toLowerCase()}|${entry.watched_on}`;
}

function Tally({ value, label, tone }) {
  return (
    <div className={`min-w-0 flex-1 rounded-xl border px-3 py-2.5 ${tone}`}>
      <div className="text-2xl font-semibold leading-none">{value}</div>
      <div className="mt-1 truncate text-xs opacity-80">{label}</div>
    </div>
  );
}

function Choice({ selected, onClick, children, label, tone = "rose" }) {
  const on = tone === "rose" ? "border-rose-700 bg-rose-950/50 text-rose-100" : "border-slate-500 bg-slate-800 text-slate-100";
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
      className={`shrink-0 rounded-full border px-2.5 py-1 text-xs transition ${selected ? on : "border-slate-700 text-slate-400 hover:text-slate-200"}`}
    >
      {children}
    </button>
  );
}

function year(movie) {
  return String(movie?.release_date || "").slice(0, 4);
}

/**
 * Bringing a watch history in from a file: choose it, let it match, look over
 * what it found, add it. Nothing is saved before the last step, and the page
 * offers the whole import back with one Undo after it.
 */
// The batch id is a uuid column, so a stand-in that is not a uuid would make
// every save fail. randomUUID needs a secure context and a 2022 browser;
// getRandomValues is older and builds the same version 4 id.
function newBatchId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export default function ImportHistorySheet({ history = [], onClose, onImported }) {
  const [step, setStep] = useState("choose");
  const [howTo, setHowTo] = useState(null);
  const [failure, setFailure] = useState(null);
  const [reportState, setReportState] = useState("idle");
  const [columnsAsk, setColumnsAsk] = useState(null);
  const [source, setSource] = useState("");
  const [fileName, setFileName] = useState("");
  const [skipped, setSkipped] = useState({ notMovies: 0, noDate: 0 });
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [recentPosters, setRecentPosters] = useState([]);
  const [matched, setMatched] = useState([]);
  // Per row: "accept", "skip", "custom", or an index into its `others`.
  const [choices, setChoices] = useState({});
  const [keepRatings, setKeepRatings] = useState(true);
  const [saveError, setSaveError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [batchId] = useState(newBatchId);
  const input = useRef(null);
  const dialog = useRef(null);
  const abort = useRef(null);
  const [opener] = useState(() => (typeof document === "undefined" ? null : document.activeElement));
  const isBusy = step === "saving";

  useModalFocus(dialog, {
    getInvoker: () => opener,
    onEscape: () => {
      if (!isBusy) onClose();
    },
  });

  useEffect(() => () => abort.current?.abort(), []);

  // Matches rows with the progress showing; null when it was abandoned.
  const runMatch = async (rows) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setStep("matching");
    setProgress({ done: 0, total: rows.length });
    setRecentPosters([]);
    const results = await matchRowsToTmdb(rows, {
      signal: controller.signal,
      onProgress: (done, total, row) => {
        if (controller.signal.aborted) return;
        setProgress({ done, total });
        if (row?.movie?.poster_path) setRecentPosters((posters) => [...posters.slice(-4), getPosterUrl(row.movie, "w185")]);
      },
    });
    return controller.signal.aborted ? null : results;
  };

  // A lookup that failed is left out until it is looked up again, never
  // added as a custom title just because TMDB did not answer.
  const defaultChoice = (row) => (row.failed ? "skip" : row.status === "none" ? "custom" : "accept");

  const match = async (rows) => {
    const results = await runMatch(rows);
    if (!results) return;
    setMatched(results);
    setChoices(Object.fromEntries(results.map((row, index) => [index, defaultChoice(row)])));
    setStep("review");
  };

  const begin = (result) => {
    if (result.ok) {
      setSource(result.source);
      setSkipped(result.skipped || { notMovies: 0, noDate: 0 });
      match(result.rows);
      return;
    }
    if (result.reason === "columns") {
      setColumnsAsk({ ...result, override: {} });
      setStep("columns");
      return;
    }
    setFailure(result);
    setStep("choose");
  };

  const handleFile = async (file) => {
    if (!file) return;
    setFailure(null);
    setReportState("idle");
    setFileName(file.name);
    begin(await readImportFile(file));
  };

  const answerColumn = (index) => {
    const kind = columnsAsk.missing[0];
    const override = { ...columnsAsk.override, [kind]: index };
    const result = readTable(columnsAsk.table, columnsAsk.name, override);
    if (result.ok || result.reason !== "columns") {
      setColumnsAsk(null);
      begin(result);
      return;
    }
    setColumnsAsk({ ...result, override });
  };

  // What would be saved, with the choices made so far. The same movie on the
  // same day twice in a file is one entry, and one already in the history is
  // counted, not sent (the database would skip it anyway).
  const plan = useMemo(() => {
    const seen = new Set();
    const entries = [];
    let already = 0;
    matched.forEach((row, index) => {
      const choice = choices[index];
      if (choice === "skip") return;
      const movie = typeof choice === "number" ? row.others[choice] : choice === "custom" ? null : row.movie;
      if (!movie && choice !== "custom") return;
      const entry = toImportEntry(row, { movie, keepRating: keepRatings });
      const key = entryKey(entry);
      if (seen.has(key)) return;
      seen.add(key);
      if (isAlreadyInHistory(entry, history)) {
        already += 1;
        return;
      }
      entries.push(entry);
    });
    return { entries, already };
  }, [matched, choices, keepRatings, history]);

  const checkRows = matched
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.status !== "new");
  const failedCount = matched.filter((row) => row.failed).length;
  const newPosters = plan.entries.filter((entry) => entry.poster_path).slice(0, 7);
  const hasRatings = matched.some((row) => row.rating !== null);

  const save = async () => {
    setStep("saving");
    setSaveError("");
    setProgress({ done: 0, total: plan.entries.length });
    const result = await saveImportedEntries(batchId, plan.entries, {
      onProgress: (done, total) => setProgress({ done, total }),
    });
    if (!result.ok) {
      // Whatever went in is in: the page shows it with its Undo, and says to
      // import the file again for the rest, which skips what is already here.
      if (result.imported > 0) {
        onImported({ batchId, imported: result.imported, source, partial: true, entries: plan.entries });
        return;
      }
      setSaveError(result.message);
      setStep("review");
      return;
    }
    onImported({ batchId, imported: result.imported, source, entries: plan.entries });
  };

  const retryFailed = async () => {
    const indexes = matched.map((row, index) => (row.failed ? index : -1)).filter((index) => index >= 0);
    const results = await runMatch(indexes.map((index) => matched[index]));
    if (!results) return;
    const byIndex = new Map(indexes.map((index, position) => [index, results[position]]));
    setMatched((rows) => rows.map((row, index) => byIndex.get(index) || row));
    setChoices((current) => ({
      ...current,
      ...Object.fromEntries(indexes.map((index) => [index, defaultChoice(byIndex.get(index))])),
    }));
    setStep("review");
  };

  const fileChip = (
    <div className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2">
      <span className="shrink-0 rounded-md bg-emerald-900/60 px-2 py-0.5 text-xs font-semibold text-emerald-200">{source}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-sm text-slate-300">{fileName}</span>
      {!isBusy && (
        <button
          type="button"
          className="text-slate-500 hover:text-slate-200"
          aria-label="Choose another file"
          onClick={() => {
            abort.current?.abort();
            setMatched([]);
            setStep("choose");
          }}
        >
          ✕
        </button>
      )}
    </div>
  );

  return (
    <div className="modal-overlay z-50" role="presentation">
      <div
        ref={dialog}
        tabIndex={-1}
        className="modal-surface flex max-h-full max-w-lg flex-col p-5 sm:p-7"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-history-title"
      >
        <div className="mb-5 flex shrink-0 items-center justify-between">
          <h3 id="import-history-title" className="section-title text-xl">Import watch history</h3>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose} disabled={isBusy}>✕</button>
        </div>

        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {step === "choose" && (
            <>
              <div
                className={`flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${isDragging ? "border-rose-500 bg-rose-950/20" : "border-slate-600 bg-slate-950/50"}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsDragging(false);
                  handleFile(event.dataTransfer?.files?.[0]);
                }}
              >
                <ImportGlyph className="h-8 w-8 text-rose-300" />
                <button type="button" className="btn btn-primary" onClick={() => input.current?.click()}>
                  Choose a file
                </button>
                <p className="hidden text-sm text-slate-500 sm:block">or drop it here</p>
                <p className="text-xs text-slate-500">.csv or .zip</p>
                <input
                  ref={input}
                  type="file"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Watch history file"
                  accept=".csv,.tsv,.txt,.zip,text/csv,application/zip"
                  onChange={(event) => {
                    handleFile(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </div>

              {failure && (
                <div className="status-error mt-4 flex flex-wrap items-center justify-between gap-3" role="alert">
                  <p>{FAILURES[failure.reason] || FAILURES.unreadable}</p>
                  {failure.reason === "unreadable" && (
                    reportState === "sent" ? (
                      <span className="text-sm">Sent. Thank you.</span>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary min-h-0 px-4 py-2 text-sm"
                        disabled={reportState === "sending"}
                        onClick={async () => {
                          setReportState("sending");
                          const result = await reportUnreadableImport(failure.headers, fileName);
                          setReportState(result.ok ? "sent" : "idle");
                        }}
                      >
                        Send report
                      </button>
                    )
                  )}
                </div>
              )}

              <p className="eyebrow mb-2 mt-5">From</p>
              <div className="flex flex-wrap gap-2">
                {SOURCES.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    aria-pressed={howTo === entry.id}
                    onClick={() => setHowTo(howTo === entry.id ? null : entry.id)}
                    className={`rounded-full border px-3 py-1.5 text-sm transition ${howTo === entry.id ? "border-rose-700 bg-rose-950/40 text-rose-100" : "border-slate-700 text-slate-300 hover:text-slate-100"}`}
                  >
                    {entry.name}
                  </button>
                ))}
              </div>
              {howTo && (
                <p className="mt-3 rounded-lg bg-slate-900/80 px-3 py-2 text-sm text-slate-300">
                  {SOURCES.find((entry) => entry.id === howTo)?.how}
                </p>
              )}
            </>
          )}

          {step === "columns" && columnsAsk && (
            <>
              <p className="text-lg text-slate-100">
                {columnsAsk.missing[0] === "title" ? "Which column is the movie?" : "Which column is the day you watched it?"}
              </p>
              <ul className="mt-4 space-y-2">
                {columnsAsk.headers.map((header, index) => {
                  if (Object.values(columnsAsk.override).includes(index)) return null;
                  const sample = columnsAsk.table.records.find((record) => String(record[index] ?? "").trim())?.[index];
                  return (
                    <li key={`${header}-${index}`}>
                      <button
                        type="button"
                        onClick={() => answerColumn(index)}
                        className="flex w-full items-baseline gap-3 rounded-xl border border-slate-700 px-3 py-2.5 text-left hover:border-slate-500"
                      >
                        <span className="shrink-0 text-sm font-medium text-slate-100">{header || `Column ${index + 1}`}</span>
                        <span className="min-w-0 flex-1 truncate text-sm text-slate-500">{sample}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {(step === "matching" || step === "saving") && (
            <>
              {fileChip}
              <div className="mt-6 flex h-28 items-end justify-center gap-2" aria-hidden="true">
                {(step === "saving" ? newPosters.slice(0, 5).map((entry) => getPosterUrl(entry, "w185")) : recentPosters).map((src, index) => (
                  <img
                    key={`${src}-${index}`}
                    src={src}
                    alt=""
                    className="h-24 w-16 rounded-lg object-cover shadow-md shadow-black/40"
                    style={{ transform: `rotate(${(index - 2) * 3}deg)` }}
                  />
                ))}
              </div>
              <div
                className="mt-6 h-2 overflow-hidden rounded-full bg-slate-800"
                role="progressbar"
                aria-label={step === "saving" ? "Adding" : "Matching"}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
              >
                <div className="h-full rounded-full bg-rose-500 transition-[width]" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
              <p className="mt-2 text-center text-sm text-slate-400">{progress.done} of {progress.total}</p>
            </>
          )}

          {step === "review" && (
            <>
              {fileChip}
              <div className="mt-4 flex gap-2">
                <Tally value={`+${plan.entries.length}`} label="new" tone="border-rose-800/70 bg-rose-950/30 text-rose-100" />
                <Tally value={plan.already} label="already here" tone="border-slate-700 text-slate-400" />
                <Tally value={checkRows.length} label="check" tone={checkRows.length ? "border-amber-700/70 bg-amber-950/20 text-amber-100" : "border-slate-700 text-slate-500"} />
              </div>
              {(skipped.notMovies > 0 || skipped.noDate > 0) && (
                <p className="mt-2 text-xs text-slate-500">
                  {[skipped.notMovies ? `${skipped.notMovies} shows left out` : "", skipped.noDate ? `${skipped.noDate} without a date left out` : ""].filter(Boolean).join(" · ")}
                </p>
              )}

              {newPosters.length > 0 && (
                <div className="mt-4 flex gap-1.5 overflow-hidden" aria-hidden="true">
                  {newPosters.map((entry, index) => (
                    <img key={`${entry.tmdb_id}-${index}`} src={getPosterUrl(entry, "w92")} alt="" className="h-[4.5rem] w-12 shrink-0 rounded-md object-cover" />
                  ))}
                  {plan.entries.length > newPosters.length && (
                    <span className="flex h-[4.5rem] w-12 shrink-0 items-center justify-center rounded-md bg-slate-800 text-xs text-slate-400">
                      +{plan.entries.length - newPosters.length}
                    </span>
                  )}
                </div>
              )}

              {failedCount > 0 && (
                <div className="status-warning mt-4 flex flex-wrap items-center justify-between gap-3" role="status">
                  <p>Couldn&apos;t look up {failedCount}.</p>
                  <button type="button" className="btn btn-secondary min-h-0 px-4 py-2 text-sm" onClick={retryFailed}>Try again</button>
                </div>
              )}

              {checkRows.length > 0 && (
                <>
                  <p className="eyebrow mb-2 mt-5 text-amber-200/90">Check</p>
                  <ul className="divide-y divide-slate-800 rounded-xl border border-slate-800" aria-label="Check these">
                    {checkRows.map(({ row, index }) => {
                      const choice = choices[index];
                      const shown = typeof choice === "number" ? row.others[choice] : row.movie;
                      const setChoice = (value) => {
                        setChoices((current) => ({ ...current, [index]: value }));
                        // Another film picked by hand gets its details too,
                        // so it saves with its length and genres.
                        if (typeof value !== "number") return;
                        withMovieDetails(row.others[value]).then((movie) => {
                          setMatched((rows) => rows.map((each, rowIndex) => (rowIndex === index
                            ? { ...each, others: each.others.map((other, otherIndex) => (otherIndex === value ? movie : other)) }
                            : each)));
                        });
                      };
                      const candidates = [
                        ...(row.movie ? [{ movie: row.movie, value: "accept" }] : []),
                        ...row.others.map((movie, otherIndex) => ({ movie, value: otherIndex })),
                      ];
                      return (
                        <li key={index} className="flex items-center gap-3 px-3 py-2">
                          {shown?.poster_path ? (
                            <img src={getPosterUrl(shown, "w92")} alt="" className="h-12 w-8 shrink-0 rounded object-cover" />
                          ) : (
                            <span className="flex h-12 w-8 shrink-0 items-center justify-center rounded bg-slate-800 text-slate-500" aria-hidden="true">?</span>
                          )}
                          <div className="min-w-0 flex-1">
                            {shown ? (
                              <>
                                <p className="truncate text-sm text-slate-100">
                                  {shown.title} <span className="text-slate-500">{year(shown)}</span>
                                </p>
                                {normalizeForCompare(shown.title) !== normalizeForCompare(row.title) && (
                                  <p className="truncate text-xs text-slate-500">{row.title}{row.year ? ` ${row.year}` : ""}</p>
                                )}
                              </>
                            ) : (
                              <p className="text-sm text-slate-300">{row.title}{row.year ? <span className="text-slate-500"> {row.year}</span> : null}</p>
                            )}
                            {/* The other films it could be, a tap each. */}
                            {candidates.length > (shown ? 1 : 0) && (
                              <div className="mt-0.5 flex flex-wrap gap-x-2">
                                {candidates.map(({ movie, value }) => (movie === shown ? null : (
                                  <button
                                    key={movie.id}
                                    type="button"
                                    className="text-xs text-slate-400 underline decoration-dotted hover:text-slate-200"
                                    onClick={() => setChoice(value)}
                                  >
                                    or {shown && movie.title === shown.title ? year(movie) || movie.title : `${movie.title} ${year(movie)}`.trim()}
                                  </button>
                                )))}
                              </div>
                            )}
                            {!shown && (
                              <div className="mt-1.5 flex gap-2">
                                <Choice selected={choice === "custom"} onClick={() => setChoice("custom")} tone="slate">Keep as custom</Choice>
                                <Choice selected={choice === "skip"} onClick={() => setChoice("skip")} tone="slate">Skip</Choice>
                              </div>
                            )}
                          </div>
                          {shown && (
                            <>
                              <Choice
                                selected={choice !== "skip"}
                                onClick={() => setChoice(choice === "skip" ? candidates[0].value : choice)}
                                label={`Add ${shown.title}`}
                              >
                                ✓
                              </Choice>
                              <Choice selected={choice === "skip"} onClick={() => setChoice("skip")} tone="slate" label={`Skip ${row.title}`}>Skip</Choice>
                            </>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              {hasRatings && (
                <div className="mt-5 flex items-center gap-3 rounded-xl bg-slate-900/80 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-100">Ratings</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400" aria-hidden="true">
                      {RATING_BANDS.map(([stars, thumb]) => (
                        <span key={stars} className="inline-flex items-center gap-1">
                          <span className="font-mono text-[12px] tracking-tight text-emerald-300">{stars}</span>
                          <span className="text-slate-600">→</span>
                          <span style={{ color: thumb > 0 ? "#fcd34d" : "#fb7185" }}><ThumbGlyph value={thumb} filled className="h-3.5" /></span>
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={keepRatings}
                    aria-label="Bring ratings"
                    onClick={() => setKeepRatings((value) => !value)}
                    className={`relative h-7 w-12 shrink-0 rounded-full border transition ${keepRatings ? "border-rose-700 bg-rose-600" : "border-slate-600 bg-slate-800"}`}
                  >
                    <span className={`absolute top-0.5 h-[1.375rem] w-[1.375rem] rounded-full bg-white shadow transition-all ${keepRatings ? "left-[1.4rem]" : "left-0.5"}`} />
                  </button>
                </div>
              )}

              {saveError && <p className="status-error mt-4" role="alert">{saveError}</p>}
            </>
          )}
        </div>

        {step === "review" && (
          <button
            type="button"
            className="btn btn-primary mt-5 w-full shrink-0"
            onClick={save}
            disabled={plan.entries.length === 0}
          >
            {plan.entries.length === 0 ? "Nothing new to add" : `Add ${plan.entries.length} to Watch History`}
          </button>
        )}
      </div>
    </div>
  );
}

function normalizeForCompare(value) {
  return String(value ?? "").trim().toLowerCase();
}
