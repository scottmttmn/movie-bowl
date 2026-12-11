import { useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useModalFocus from "../hooks/useModalFocus";
import { buildYearRecap } from "../utils/yearRecap";
import RecapTicket from "./RecapTicket";
import "./YearRecap.css";

function Poster({ movie }) {
  const [failed, setFailed] = useState(false);
  const path = movie.poster_path;
  return <div className="recap-poster">
    {path && !failed
      ? <img alt={movie.title} src={`https://image.tmdb.org/t/p/w200${path}`} onError={() => setFailed(true)} />
      : <span>{movie.title}</span>}
  </div>;
}

function slidesFor({ movies, duration, timed, genre, favorites, busiest, month, contributors }) {
  const slides = [{
    title: "You watched",
    number: movies.length,
    caption: movies.length === 1 ? "movie." : "movies together.",
    movies,
    detail: duration
      ? `${duration} of screen time${timed < movies.length ? ` across ${timed} with known runtimes` : ""}.`
      : `First pick of the year: ${movies[0].title}`,
  }];
  if (genre) slides.push({
    title: "Top genre", number: favorites.length, movies: favorites,
    caption: genre,
    detail: `Your first ${genre.toLowerCase()} pick was ${favorites[0].title}.`,
  });
  if (movies.length > 1) slides.push({
    title: "Busiest month", number: busiest.length, movies: busiest,
    caption: `${busiest.length === 1 ? "movie" : "movies"} in ${month}.`,
    detail: `${busiest[0].title} kicked off the month.`,
  });
  if (contributors.length) slides.push({
    title: "Behind the picks", number: contributors.length, movies: movies.slice(-3),
    caption: contributors.length === 1 ? "contributor" : "contributors",
    detail: contributors.map(({ label, count }) => `${label} (${count})`).join(" · "),
  });
  return slides;
}

function Reel({ recap, name, onClose, invoker }) {
  const dialog = useRef(null);
  useModalFocus(dialog, { onEscape: onClose, getInvoker: invoker });
  const [step, setStep] = useState(0);
  const slides = useMemo(() => slidesFor(recap), [recap]);
  const slide = slides[step];
  function go(index) {
    setStep(index);
    dialog.current.scrollTop = 0;
    dialog.current.focus();
  }
  return createPortal(
    <div className="recap-overlay" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`${recap.year} movie recap`} ref={dialog} tabIndex={-1}
        className={`recap-card ${slide ? "" : "recap-end"}`}>
        <div className="recap-progress" aria-hidden="true">
          {Array.from({ length: slides.length + 1 }, (_, i) => <i key={i} style={{ opacity: i <= step ? 1 : 0.3 }} />)}
        </div>
        <div className="recap-head">
          <img src="/icon-192.png" alt="" /><strong>{name}</strong> · {recap.year}
          <button type="button" aria-label="Close recap" onClick={onClose}>×</button>
        </div>
        <div aria-live="polite" aria-atomic="true">
          {slide ? <div key={step} className="recap-story">
            <h2>{slide.title}</h2>
            <div className="recap-number" style={{ fontSize: slide.number >= 100 ? "5rem" : undefined }}>{slide.number}</div>
            <div className="recap-fan">
              {slide.movies.slice(0, 3).map((movie, i) => <Poster key={i} movie={movie} />)}
            </div>
            <h3>{slide.caption}</h3>
            <p>{slide.detail}</p>
          </div> : <RecapTicket recap={recap} name={name} />}
        </div>
        <div className="recap-buttons">
          {step > 0 && <button type="button" aria-label="Previous highlight" onClick={() => go(step - 1)}>←</button>}
          <button type="button" className="recap-action" onClick={() => go(slide ? step + 1 : 0)}>
            {slide ? (slides[step + 1]?.title || "See your ticket") + " →" : "Replay ↻"}
          </button>
        </div>
      </div>
    </div>, document.body
  );
}

export default function YearRecap({ watched, name }) {
  const [open, setOpen] = useState(false);
  const button = useRef(null);
  const invoker = useCallback(() => button.current, []);
  const today = new Date().setHours(23, 59, 59, 999);
  const recap = useMemo(() => buildYearRecap(watched, new Date(today)), [watched, today]);
  if (!recap) return null;
  return <>
    <button ref={button} type="button" aria-haspopup="dialog" className="recap-banner" onClick={() => setOpen(true)}>
      <span aria-hidden="true">✦</span> Your {recap.year} recap is ready <span aria-hidden="true">→</span>
    </button>
    {open && <Reel recap={recap} name={name || "Movie Bowl"} onClose={() => setOpen(false)} invoker={invoker} />}
  </>;
}
