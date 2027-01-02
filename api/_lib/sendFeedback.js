import { getSupabaseAdmin } from "./supabaseAdmin.js";
import { recordEmailUsage } from "./usageCounters.js";

// Where reports are mailed. The same address the About page already publishes
// as the support contact; FEEDBACK_EMAIL_TO moves it without a deploy.
const DEFAULT_FEEDBACK_TO = "scottmttmn@gmail.com";

const LIMITS = { message: 4000, errorText: 2000, page: 300, device: 400, build: 80, email: 254 };

// A request for the Google TV app rides the same route as feedback: Scott adds
// the address to the Play Console's internal test by hand and replies with
// Play's opt-in link, so it needs no table, function or slot of its own. See
// output/designs/tv-app-request.md.
const TV_REQUEST = "tv_request";
const TV_REQUEST_PREFIX = "TV app request: ";

// Loose on purpose: Google decides what a Google account is. This only keeps
// out what could not be one, and anything that would break a mail header.
function readGoogleEmail(value) {
  const address = text(value);
  if (!address || address.length > LIMITS.email) return null;
  return /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(address) ? address : null;
}

function getBearerToken(req) {
  const authorization = req.headers?.authorization || req.headers?.Authorization;
  if (typeof authorization !== "string") return null;
  return authorization.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null;
}

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body;
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

// Context fields are trimmed to fit rather than refused: a long user agent is
// not the sender's fault, and losing the report over it would be.
function clip(value, limit) {
  return text(value).slice(0, limit);
}

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]
  );
}

// Invite, scanned-code and shared-link routes carry a credential as their
// second segment. The same rule as src/lib/feedback.js, which api/ cannot
// import.
function redactPage(path) {
  // Normalize the way the router reads a path -- decoded, any case, repeated
  // slashes ignored -- so that every spelling of a token route is caught.
  const segments = String(path || "")
    .split("/")
    .map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    })
    .join("/")
    .split("/")
    .filter(Boolean);
  if (segments.length > 1 && /^(accept-invite|join|mix|add-to-bowl|w|r)$/i.test(segments[0].trim())) {
    return `/${segments[0].trim().toLowerCase()}/:token`;
  }
  return path;
}

export function buildTvRequestEmail({ email, googleEmail, device, build }) {
  const details = [
    ["Google account", googleEmail],
    ["Signed in as", email || "unknown"],
    ["Device", device || "unknown"],
    ["Build", build || "unknown"],
  ];
  const ask = "Add the Google account to the TV app's internal test in the Play Console, then reply with the opt-in link.";
  return {
    subject: `Movie Bowl TV app request: ${googleEmail}`,
    text: [ask, "", ...details.map(([label, value]) => `${label}: ${value}`)].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a;">
        <p style="margin:0 0 16px;">${escapeHtml(ask)}</p>
        <table style="font-size:13px;color:#475569;">
          ${details.map(([label, value]) => `<tr><td style="padding-right:12px;">${label}</td><td>${escapeHtml(value)}</td></tr>`).join("")}
        </table>
      </div>
    `.trim(),
  };
}

export function buildFeedbackEmail({ email, message, errorText, page, device, build }) {
  const kind = errorText ? "error report" : "feedback";
  const firstLine = (message || errorText).split("\n")[0].slice(0, 60);
  const details = [
    ["From", email || "unknown"],
    ["Page", page || "unknown"],
    ["Device", device || "unknown"],
    ["Build", build || "unknown"],
  ];

  return {
    subject: `Movie Bowl ${kind}: ${firstLine}`,
    text: [
      message || "(no message)",
      ...(errorText ? ["", `Error: ${errorText}`] : []),
      "",
      ...details.map(([label, value]) => `${label}: ${value}`),
    ].join("\n"),
    html: `
      <div style="font-family:Arial,sans-serif;line-height:1.5;color:#0f172a;">
        <p style="margin:0 0 16px;white-space:pre-wrap;">${escapeHtml(message || "(no message)")}</p>
        ${errorText ? `<pre style="margin:0 0 16px;padding:10px;background:#f1f5f9;border-radius:8px;white-space:pre-wrap;">${escapeHtml(errorText)}</pre>` : ""}
        <table style="font-size:13px;color:#475569;">
          ${details.map(([label, value]) => `<tr><td style="padding-right:12px;">${label}</td><td>${escapeHtml(value)}</td></tr>`).join("")}
        </table>
      </div>
    `.trim(),
  };
}

export default async function sendFeedback(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  const accessToken = getBearerToken(req);
  if (!accessToken) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const body = parseBody(req);
  const isTvRequest = body.kind === TV_REQUEST;
  const googleEmail = isTvRequest ? readGoogleEmail(body.googleEmail) : null;
  if (isTvRequest && !googleEmail) {
    res.status(400).json({ error: "That doesn't look like an email address." });
    return;
  }
  // Saved as an ordinary report, so it lands in the same table under the same
  // hourly limit; the prefix is what tells the two apart there.
  const message = isTvRequest ? `${TV_REQUEST_PREFIX}${googleEmail}` : text(body.message);
  const errorText = isTvRequest ? "" : clip(body.errorText, LIMITS.errorText);
  if (!message && !errorText) {
    res.status(400).json({ error: "Write something first." });
    return;
  }
  if (message.length > LIMITS.message) {
    res.status(400).json({ error: "That is longer than we can take. Trim it a little." });
    return;
  }
  // The client already does this; an older or hand-made request may not.
  const page = redactPage(clip(body.page, LIMITS.page));
  const device = clip(body.device, LIMITS.device);
  const build = clip(body.build, LIMITS.build);

  let admin;
  try {
    admin = getSupabaseAdmin();
  } catch (error) {
    console.error("[api/feedback] Missing Supabase configuration", error);
    res.status(500).json({ error: "Feedback is not available right now." });
    return;
  }

  let user;
  try {
    const { data, error } = await admin.auth.getUser(accessToken);
    if (error) throw error;
    user = data?.user;
  } catch {
    user = null;
  }
  if (!user) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }

  const { data: recorded, error: recordError } = await admin.rpc("record_feedback_report", {
    p_user_id: user.id,
    p_message: message,
    p_error_text: errorText || null,
    p_page: page || null,
    p_device: device || null,
    p_build: build || null,
  });
  if (recordError) {
    console.error("[api/feedback] Failed to record report", recordError);
    res.status(500).json({ error: "Could not send that. Try again." });
    return;
  }
  if (recorded?.code === "rate_limited") {
    res.status(429).json({ error: "That's a lot at once. Try again in a while.", code: "rate_limited" });
    return;
  }

  // The report is saved; the mail only tells Scott it is there. A mail failure
  // is logged rather than returned, because telling the sender to try again
  // would only save a second copy.
  const resendApiKey = process.env.RESEND_API_KEY;
  const from = process.env.INVITE_EMAIL_FROM;
  if (resendApiKey && from) {
    try {
      const email = isTvRequest
        ? buildTvRequestEmail({ email: user.email, googleEmail, device, build })
        : buildFeedbackEmail({ email: user.email, message, errorText, page, device, build });
      // A TV request's reply carries the install link, which belongs with the
      // Google account the sheet said it would go to, as well as the sign-in.
      const replyTo = [...new Set([isTvRequest ? googleEmail : null, user.email].filter(Boolean))];
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendApiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [process.env.FEEDBACK_EMAIL_TO || DEFAULT_FEEDBACK_TO],
          ...(replyTo.length ? { reply_to: replyTo.length === 1 ? replyTo[0] : replyTo } : {}),
          subject: email.subject,
          html: email.html,
          text: email.text,
        }),
      });
      if (!response.ok) {
        console.error("[api/feedback] Resend refused the mail", response.status);
      }
    } catch (error) {
      console.error("[api/feedback] Failed to mail report", error);
    }
    // Feedback spends the same daily mail allowance as invitations, so it is
    // counted against the same meter -- attempts, as invites/send counts them.
    await recordEmailUsage(1, { label: "feedback", client: admin });
  } else {
    console.error("[api/feedback] Missing mail configuration; report saved without mail");
  }

  res.status(200).json({ ok: true });
}
