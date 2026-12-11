import { useMemo } from "react";

// Use the same locally drawn PNG for the preview and download. Keeping remote
// posters out of the canvas means a missing image can never block saving.
function drawTicket({ year, movies, duration, timed, genre, month, busiest, contributors, through }, name) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1680;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(3, 3);
  const ink = "#321c21", red = "#b71d32", paper = "#ffebc7";
  function text(value, x, y, font, width, color = ink, align = "center") {
    ctx.font = font;
    ctx.textAlign = align;
    ctx.fillStyle = color;
    let copy = String(value);
    const chars = Array.from(copy);
    while (chars.length && ctx.measureText(copy).width > width) {
      chars.pop();
      copy = chars.join("") + "…";
    }
    ctx.fillText(copy, x, y);
  }
  const mono = "bold 14px monospace";
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 360, 560);
  ctx.fillStyle = red;
  ctx.fillRect(0, 0, 360, 44);
  text(`★  MOVIE BOWL  •  ${year}  ★`, 180, 28, "bold 17px monospace", 330, paper);
  text(name, 180, 77, mono, 316);
  text("A year at", 180, 129, "bold 49px Georgia", 332);
  text("the movies", 180, 174, "bold 49px Georgia", 332);
  for (const y of [193, 197, 296, 300]) ctx.fillRect(22, y, 316, 1);
  ctx.fillRect(180, 210, 1, 74);
  text(movies.length, 100, 254, "bold 49px Georgia", 142, red);
  text(movies.length === 1 ? "MOVIE" : "MOVIES", 100, 278, mono, 140);
  text(duration || "—", 260, 250, duration.length > 7 ? "bold 23px Georgia" : "bold 31px Georgia", 154, red);
  text(timed === movies.length ? "RUNTIME" : "KNOWN TIME", 260, 278, mono, 144);
  const rows = [
    ["First film", movies[0].title],
    ["Latest film", movies.at(-1).title],
    ["Top genre", genre || "—"],
    ["Busiest month", month + " · " + busiest.length],
    ["Contributors", contributors.length || "—"],
  ];
  rows.forEach(([key, value], i) => {
    text(key, 23, 330 + i * 27, "14px monospace", 121, ink, "left");
    text(value, 337, 330 + i * 27, mono, 191, ink, "right");
  });
  for (let x = 0; x < 360; x += 9) ctx.fillRect(x, 458, 5, 1);
  for (const x of [0, 360]) {
    ctx.beginPath();
    ctx.arc(x, 458, 12, 0, Math.PI * 2);
    ctx.globalCompositeOperation = "destination-out";
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }
  for (let x = 29; x < 331; x += 17) {
    ctx.fillRect(x, 478, 2, 39);
    ctx.fillRect(x + 4, 478, 5, 39);
    ctx.fillRect(x + 12, 478, 1, 39);
  }
  text(`MB–${year}   •   JAN 1 – ${through.toUpperCase()}`, 180, 542, mono, 320);
  return canvas.toDataURL("image/png");
}

export default function RecapTicket({ recap, name }) {
  const image = useMemo(() => drawTicket(recap, name), [recap, name]);
  if (!image) return <p>Ticket images are unavailable in this browser.</p>;
  return <>
    <img className="recap-ticket" src={image} alt={`${name} • ${recap.year} • First film: ${recap.movies[0].title}. Latest film: ${recap.movies.at(-1).title}. ${recap.movies.length} watched through ${recap.through}.`} />
    <a className="recap-action" href={image} download={`Movie-Bowl-${recap.year}.png`}>Save ticket ↓</a>
  </>;
}
