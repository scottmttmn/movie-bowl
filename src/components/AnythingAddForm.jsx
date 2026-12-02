import { useId, useState } from "react";
import useBowlTags from "../hooks/useBowlTags";
import { MAX_MOVIE_NOTE_LENGTH } from "../utils/movieNote";
import { MAX_CUISINE_LENGTH, MAX_RESTAURANT_NAME_LENGTH, normalizeCuisine, normalizeSlipLink } from "../utils/restaurants";

// The slip for a bowl that holds anything: what it is, one tag from the
// bowl's own or a new one, an optional link, and why it is in the bowl.
// Nothing is looked up, so nothing here waits on an outside service.
export default function AnythingAddForm({
  bowlId,
  bowlName,
  initialName = "",
  disabled = false,
  pending = false,
  onSubmit,
  onDraftChange,
  feedback = null,
  loadTags = useBowlTags,
}) {
  const savedTags = loadTags(bowlId);
  const [name, setName] = useState(initialName);
  const [tag, setTag] = useState(null);
  // Null while choosing from the bowl's tags; a string while typing a new one.
  const [newTag, setNewTag] = useState(null);
  // Tags made this session, so a second slip can pick one without retyping.
  const [madeTags, setMadeTags] = useState([]);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const id = useId();
  const tags = [...new Set([...savedTags, ...madeTags])].sort((a, b) => a.localeCompare(b));
  const chosenTag = newTag !== null ? normalizeCuisine(newTag) : tag;
  const trimmedLink = link.trim();
  const linkInvalid = Boolean(trimmedLink) && !normalizeSlipLink(trimmedLink);
  const canSubmit = Boolean(name.trim()) && !linkInvalid && !disabled && !pending;

  const changed = (apply) => (value) => {
    apply(value);
    onDraftChange?.();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canSubmit) return;
    const result = await onSubmit({
      title: name.trim(),
      cuisine: chosenTag,
      link: normalizeSlipLink(trimmedLink),
      note,
      isCustomEntry: true,
    });
    if (result?.ok) {
      if (chosenTag && !tags.includes(chosenTag)) setMadeTags((previous) => [...previous, chosenTag]);
      setName("");
      setTag(null);
      setNewTag(null);
      setLink("");
      setNote("");
    }
  };

  const chipClass = (selected) => `rounded-full border px-3 py-1.5 text-sm font-medium transition ${
    selected ? "border-violet-400 bg-violet-800 text-white" : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500"
  }`;

  return (
    // The link box is type="url" for the phone's keyboard, but a bare domain
    // is welcome and gets https here, so the browser's own check stays off.
    <form className="space-y-4" onSubmit={submit} noValidate aria-label={`Add a slip to ${bowlName}`}>
      <div>
        <label htmlFor={`${id}-name`} className="sr-only">What's on the slip</label>
        <input
          id={`${id}-name`}
          name="slip_name"
          className="input-field w-full"
          placeholder="Pottery class"
          autoComplete="off"
          maxLength={MAX_RESTAURANT_NAME_LENGTH}
          value={name}
          disabled={disabled}
          onChange={(event) => changed(setName)(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tag">
        {tags.map((option) => {
          const selected = newTag === null && tag === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={disabled}
              // A second tap clears it: a tag is optional, and a chip that
              // cannot be unpicked forces a guess.
              onClick={() => {
                setNewTag(null);
                changed(setTag)(selected ? null : option);
              }}
              className={chipClass(selected)}
            >
              {option}
            </button>
          );
        })}
        {newTag === null ? (
          <button
            type="button"
            className="rounded-full border border-dashed border-slate-600 px-3 py-1.5 text-sm text-slate-400 hover:border-slate-400"
            aria-label="New tag"
            disabled={disabled}
            onClick={() => setNewTag("")}
          >
            +
          </button>
        ) : (
          <input
            // Asked for with a tap, so the box the tap made takes the keys.
            autoFocus
            className="w-32 rounded-full border border-violet-400 bg-slate-900 px-3 py-1.5 text-sm text-slate-100"
            aria-label="New tag"
            maxLength={MAX_CUISINE_LENGTH}
            value={newTag}
            disabled={disabled}
            onChange={(event) => changed(setNewTag)(event.target.value)}
            onBlur={() => { if (!newTag.trim()) setNewTag(null); }}
          />
        )}
      </div>
      <div>
        <div className="relative">
          <svg aria-hidden="true" viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
            <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
          </svg>
          <label htmlFor={`${id}-link`} className="sr-only">Link (optional)</label>
          <input
            id={`${id}-link`}
            name="slip_link"
            type="url"
            inputMode="url"
            autoComplete="off"
            className="input-field w-full pl-10"
            placeholder="Link"
            value={link}
            disabled={disabled}
            aria-invalid={linkInvalid || undefined}
            aria-describedby={linkInvalid ? `${id}-link-error` : undefined}
            onChange={(event) => changed(setLink)(event.target.value)}
          />
        </div>
        {linkInvalid && <p id={`${id}-link-error`} className="mt-1 text-sm text-amber-300">That doesn't look like a web link.</p>}
      </div>
      <div>
        <label htmlFor={`${id}-note`} className="sr-only">Why it's in the bowl (optional)</label>
        <textarea
          id={`${id}-note`}
          name="slip_note"
          className="input-field min-h-16 w-full"
          maxLength={MAX_MOVIE_NOTE_LENGTH}
          placeholder="Why it's in the bowl"
          value={note}
          disabled={disabled}
          onChange={(event) => changed(setNote)(event.target.value)}
        />
      </div>
      <button type="submit" className="btn btn-primary w-full" disabled={!canSubmit}>
        {pending ? "Adding…" : `Add to ${bowlName}`}
      </button>
      {feedback}
    </form>
  );
}
