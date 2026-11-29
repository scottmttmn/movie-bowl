import { RUNTIME_FILTER_MAX_MINUTES } from "../../utils/drawSettings";
import { DEVICE_LENGTH_LIMITS } from "../../utils/deviceDrawSettings";
import { formatMinutes } from "../../utils/filterSummaries";

// The steps a press walks through, and the only values this TV may store.
const TV_LENGTH_STEPS = DEVICE_LENGTH_LIMITS;

export function describeTvLength(minutes) {
  if (minutes === 150) return "2½ hr";
  return formatMinutes(minutes);
}

// A limit the phone set between the steps moves up to the next one, so a
// press never makes the draw narrower than it was by surprise. Steps below
// the account's shortest length are skipped: a two-hour cap on a bowl that
// asks for at least two and a half would leave an upside-down range.
export function nextTvLength(maxMinutes, minMinutes = 0) {
  const current = Number(maxMinutes);
  const floor = Math.max(0, Number(minMinutes) || 0);
  const isAny = !Number.isFinite(current) || current <= 0 || current >= RUNTIME_FILTER_MAX_MINUTES;
  const next = TV_LENGTH_STEPS.slice(1).find((step) => step >= floor && (isAny || step > current));
  return next ?? RUNTIME_FILTER_MAX_MINUTES;
}
