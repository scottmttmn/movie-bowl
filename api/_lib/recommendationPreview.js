import { getSupabaseAdmin } from "./supabaseAdmin.js";
import { tmdbFetch } from "./tmdb.js";

// A phone draws a link's preview from the page's first HTML and runs none of
// its script, and ours is the same empty page at every address. So a
// recommendation link answers this instead: the movie's tags for the phone,
// and for a person one line that carries on to the app at the same address,
// marked ?open so it is not sent here again.
const CARRY_ON = `<script>
      var url = new URL(location.href);
      url.searchParams.set("open", "1");
      location.replace(url.href);
    </script>`;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderPreview(preview) {
  const title = preview?.title || "Movie Bowl";
  const tags = [
    ["og:site_name", "Movie Bowl"],
    ["og:type", "website"],
    ["og:title", title],
    ["og:description", preview?.description],
    ["og:image", preview?.image],
  ].filter(([, value]) => value);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, nofollow" />
    <meta name="theme-color" content="#02040a" />
    <title>${escapeHtml(title)}</title>
    ${tags.map(([property, content]) => `<meta property="${property}" content="${escapeHtml(content)}" />`).join("\n    ")}
    <meta name="twitter:card" content="summary" />
    <style>body { margin: 0; background: #02040a; }</style>
    ${CARRY_ON}
  </head>
  <body><noscript><a href="?open=1" style="color:#fff">Movie Bowl</a></noscript></body>
</html>
`;
}

async function readPreview(token) {
  const { data, error } = await getSupabaseAdmin().rpc("get_movie_recommendation", { p_token: token });
  if (error) throw error;
  if (!data?.tmdb_id) return null;
  const movie = await tmdbFetch(`/movie/${encodeURIComponent(data.tmdb_id)}`, { signal: AbortSignal.timeout(3000) });
  const year = movie.release_date ? ` (${String(movie.release_date).slice(0, 4)})` : "";
  return {
    title: `${movie.title}${year}`,
    description: data.note
      ? [data.from_name, data.note].filter(Boolean).join(": ")
      : data.from_name ? `Recommended by ${data.from_name}` : null,
    image: movie.poster_path ? `https://image.tmdb.org/t/p/w500${movie.poster_path}` : null,
  };
}

export default async function recommendationPreview(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  let preview = null;
  try {
    const token = String(req.query?.token || "");
    if (/^[0-9a-f]{32}$/.test(token)) preview = await readPreview(token);
  } catch (error) {
    // The preview is a nicety and the page is not: whoever tapped the link
    // still goes on to it, and it says what went wrong if anything did.
    console.error("[api/recommendation-preview] Failed to read a recommendation", error?.code || error?.statusCode || error?.name);
  }
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.status(200).send(renderPreview(preview));
}
