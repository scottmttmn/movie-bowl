import { RUNTIME_FILTER_MAX_MINUTES } from "../../utils/drawSettings";
import { DEVICE_LENGTH_LIMITS } from "../../utils/deviceDrawSettings";
import { formatMinutes } from "../../utils/filterSummaries";

// The steps a press walks through, and the only values this TV may store.
const TV_LENGTH_STEPS = DEVICE_LENGTH_LIMITS;

export function describeTvLength(minutes) {
  if (minutes === 150) return "2½ hr";
  return formatMinutes(minutes);
}

export function nextTvLength(maxMinutes) {
  const current = Number(maxMinutes);
  if (!Number.isFinite(current) || current <= 0 || current >= RUNTIME_FILTER_MAX_MINUTES) return TV_LENGTH_STEPS[1];
  // A limit the phone set between the steps moves up to the next one, so a
  // press never makes the draw narrower than it was by surprise.
  const next = TV_LENGTH_STEPS.slice(1).find((step) => step > current);
  return next ?? RUNTIME_FILTER_MAX_MINUTES;
}
