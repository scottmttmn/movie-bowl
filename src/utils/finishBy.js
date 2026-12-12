import { RUNTIME_FILTER_MAX_MINUTES } from "./drawSettings";

// Finish by: the time tonight's movie has to be over, read as the longest a
// movie may run from now. It is the Length filter's longest end seen from the
// clock rather than a second limit beside it, so the two can never disagree:
// a chosen time moves the slider's thumb, and a dragged thumb names its time.
//
// A chosen time holds the time. The evening moves on, so its length shrinks
// minute by minute, and once the time has passed the bowl goes back to the
// account's saved Length. A dragged length holds the length, as it always did.
// There is no allowance for trailers or settling in: a runtime already
// carries its end credits, and a buffer was one more number to explain.
const KEY_PREFIX = "movieBowl.finishBy.v1";
const STEP_MS = 30 * 60 * 1000;
// The earliest chip leaves room for a short feature.
const SHORTEST_FEATURE_MS = 90 * 60 * 1000;
export const FINISH_BY_CHOICE_COUNT = 4;
// A finish time is for tonight. One saved for further ahead than an evening
// is not something this page wrote, so it is ignored.
const LONGEST_EVENING_MS = 12 * 60 * 60 * 1000;

function storageKey(userId, scope) {
  return userId && scope ? `${KEY_PREFIX}:${userId}:${scope}` : null;
}

function asTime(value) {
  if (value === null || value === undefined || value === "") return null;
  const time = value instanceof Date ? value.getTime() : Number(value);
  return Number.isFinite(time) ? time : null;
}

// The finish time still in force, as epoch milliseconds, or null.
export function liveFinishBy(endsAt, now = Date.now()) {
  const time = asTime(endsAt);
  if (time === null || time <= now || time - now > LONGEST_EVENING_MS) return null;
  return time;
}

export function readFinishBy(userId, scope, now = Date.now()) {
  const key = storageKey(userId, scope);
  if (!key) return null;
  try {
    return liveFinishBy(JSON.parse(window.localStorage.getItem(key) || "null")?.endsAt, now);
  } catch {
    // Storage unavailable: the bowl simply has no finish time on this visit.
    return null;
  }
}

export function writeFinishBy(userId, scope, endsAt) {
  const key = storageKey(userId, scope);
  if (!key) return;
  try {
    if (endsAt === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify({ endsAt: asTime(endsAt) }));
  } catch {
    // Not remembered; the time still holds for this visit.
  }
}

// Whole minutes between now and the finish time: the longest movie that ends
// in time.
export function minutesUntil(endsAt, now = Date.now()) {
  const time = asTime(endsAt);
  if (time === null) return null;
  return Math.max(0, Math.floor((time - now) / 60000));
}

// When a movie of the given longest length started now would end, or null
// for no limit.
export function endsAtForLength(maxMinutes, now = Date.now()) {
  const minutes = Number(maxMinutes);
  if (!Number.isFinite(minutes) || minutes <= 0 || minutes >= RUNTIME_FILTER_MAX_MINUTES) return null;
  return now + minutes * 60000;
}

// The Length filter as tonight's draw applies it. With a finish time, its
// minutes are the longest end. The clock also wins over a shortest length it
// has fallen under: a movie that cannot be over in time is the one thing
// choosing a time asked to avoid. In the last minute before the time the
// limit stays one minute rather than zero, because the runtime filter reads a
// longest length of zero as no limit at all.
export function applyFinishBy({ minMinutes, maxMinutes }, finishByMinutes) {
  if (!Number.isFinite(finishByMinutes)) return { minMinutes, maxMinutes };
  const longest = Math.max(1, finishByMinutes);
  return {
    minMinutes: Math.min(Number(minMinutes) || 0, longest),
    maxMinutes: longest,
  };
}

// The first :00 or :30 on the local clock at or after the time. Rounding the
// epoch instead would land on :15 and :45 wherever the zone's offset is not a
// whole half hour (Nepal, Chatham), and nobody there could choose 10:30.
function nextLocalHalfHour(time) {
  const date = new Date(time);
  if (date.getSeconds() === 0 && date.getMilliseconds() === 0 && date.getMinutes() % 30 === 0) return time;
  date.setSeconds(0, 0);
  date.setMinutes(Math.floor(date.getMinutes() / 30) * 30 + 30);
  return date.getTime();
}

// The half hours on offer: the first one with room for a short feature, then
// the next few. When the current limit ends between them -- a length dragged
// on the slider, or an evening moving on -- it takes the nearest one's place,
// so the row always shows the limit in force.
export function finishByChoices(now = Date.now(), currentEndsAt = null) {
  const first = nextLocalHalfHour(now + SHORTEST_FEATURE_MS);
  const choices = Array.from({ length: FINISH_BY_CHOICE_COUNT }, (_, index) => first + index * STEP_MS);
  const current = asTime(currentEndsAt);
  if (current === null || choices.includes(current)) return choices;
  let nearest = 0;
  choices.forEach((choice, index) => {
    if (Math.abs(choice - current) < Math.abs(choices[nearest] - current)) nearest = index;
  });
  return choices.map((choice, index) => (index === nearest ? current : choice)).sort((a, b) => a - b);
}

// The next stop for a remote, which has one button: from no time to the
// first half hour, along the row, then back to none.
export function nextFinishBy(now = Date.now(), currentEndsAt = null) {
  const choices = finishByChoices(now);
  const current = asTime(currentEndsAt);
  if (current === null) return choices[0];
  return choices.find((choice) => choice > current) ?? null;
}

// "10:30": the clock face people say out loud, without the evening's PM.
export function formatFinishTime(endsAt) {
  const time = asTime(endsAt);
  if (time === null) return "";
  const date = new Date(time);
  return `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, "0")}`;
}
