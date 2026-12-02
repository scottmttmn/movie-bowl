// What Movie Bowl asks Google Places (New) and how it reads the answers: the
// requests' addresses and field masks, and the parsers that turn Google's
// replies into what the restaurant sheets use. The three handlers and the
// scheduled API check (scripts/api-checks/) share them, so the check asks
// exactly what the app asks. Nothing here may import a package: the check
// runs without npm install.

export const AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete";
export const AUTOCOMPLETE_FIELDS = [
  "suggestions.placePrediction.placeId",
  "suggestions.placePrediction.structuredFormat",
  "suggestions.placePrediction.types",
].join(",");
export const DETAILS_URL = "https://places.googleapis.com/v1/places/";
export const DETAILS_FIELDS = [
  "currentOpeningHours.openNow",
  "currentOpeningHours.nextOpenTime",
  "currentOpeningHours.nextCloseTime",
  "utcOffsetMinutes",
  "timeZone",
  "businessStatus",
  "nationalPhoneNumber",
  "internationalPhoneNumber",
  "websiteUri",
  "googleMapsUri",
  "reservable",
].join(",");

// Hours alone: adding a field from the drawn sheet's list would bill this
// request on that sheet's line instead of its own.
export const HOURS_FIELDS = [
  "currentOpeningHours.periods",
  "regularOpeningHours.periods",
  "businessStatus",
  "utcOffsetMinutes",
  "timeZone",
].join(",");

export const TIME_ZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+){0,2}$/;

// Places carry every type they have, most specific first, so the first one
// that names a cuisine wins: a pizzeria is also an Italian restaurant, and is
// filed as Pizza. Strings match the add sheet's chips (src/utils/restaurants.js,
// which api/ cannot import).
const CUISINE_BY_TYPE = {
  pizza_restaurant: "Pizza",
  mexican_restaurant: "Mexican",
  chinese_restaurant: "Chinese",
  italian_restaurant: "Italian",
  thai_restaurant: "Thai",
  sushi_restaurant: "Sushi",
  indian_restaurant: "Indian",
  barbecue_restaurant: "BBQ",
  mediterranean_restaurant: "Mediterranean",
  greek_restaurant: "Mediterranean",
  lebanese_restaurant: "Mediterranean",
  middle_eastern_restaurant: "Mediterranean",
  turkish_restaurant: "Mediterranean",
  american_restaurant: "American",
  hamburger_restaurant: "American",
  steak_house: "American",
  diner: "American",
  pub: "Pub",
  bar: "Pub",
  wine_bar: "Pub",
  cafe: "Cafe",
  coffee_shop: "Cafe",
  tea_house: "Cafe",
};

// Anything someone might draw to go and eat or drink at. Autocomplete filters
// only on a place's primary type, which would miss an "italian_restaurant"
// asked for as "restaurant", so the request is open and this does the sorting.
const EATING_TYPES = new Set([
  "restaurant", "food", "meal_takeaway", "meal_delivery", "bakery", "bar",
  "cafe", "coffee_shop", "pub", "brewery", "winery", "ice_cream_shop",
  ...Object.keys(CUISINE_BY_TYPE),
]);

export function cuisineFromTypes(types) {
  for (const type of Array.isArray(types) ? types : []) {
    if (CUISINE_BY_TYPE[type]) return CUISINE_BY_TYPE[type];
  }
  return null;
}

// "Water St, Decorah, IA, USA" reads as "Water St, Decorah": enough to tell
// two of the same name apart, short enough for a phone row.
export function shortenAddress(text) {
  const parts = String(text || "").split(",").map((part) => part.trim()).filter(Boolean);
  return parts.slice(0, 2).join(", ");
}

export function toPlaceResults(body) {
  const results = [];
  for (const suggestion of Array.isArray(body?.suggestions) ? body.suggestions : []) {
    const prediction = suggestion?.placePrediction;
    const placeId = typeof prediction?.placeId === "string" ? prediction.placeId : "";
    const name = String(prediction?.structuredFormat?.mainText?.text || "").trim();
    const types = Array.isArray(prediction?.types) ? prediction.types : [];
    if (!placeId || !name || !types.some((type) => EATING_TYPES.has(type))) continue;
    results.push({
      placeId,
      name,
      address: shortenAddress(prediction?.structuredFormat?.secondaryText?.text),
      cuisine: cuisineFromTypes(types),
    });
  }
  return results;
}

function httpsUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function isoTime(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}

export function toPlaceDetails(body) {
  const hours = body?.currentOpeningHours;
  const phone = String(body?.internationalPhoneNumber || "").replace(/[^\d+]/g, "");
  return {
    closedForGood: body?.businessStatus === "CLOSED_PERMANENTLY",
    openNow: typeof hours?.openNow === "boolean" ? hours.openNow : null,
    nextOpenTime: isoTime(hours?.nextOpenTime),
    nextCloseTime: isoTime(hours?.nextCloseTime),
    utcOffsetMinutes: Number.isInteger(body?.utcOffsetMinutes) ? body.utcOffsetMinutes : null,
    // The IANA zone, so a time past a daylight-saving change reads right.
    timeZone: TIME_ZONE_PATTERN.test(String(body?.timeZone?.id || "")) ? body.timeZone.id : null,
    phone: phone.length >= 5 ? phone : null,
    phoneLabel: String(body?.nationalPhoneNumber || "").trim() || null,
    website: httpsUrl(body?.websiteUri),
    // Google Maps is where its reservation partners take the booking.
    reserveUrl: body?.reservable === true ? httpsUrl(body?.googleMapsUri) : null,
  };
}

function point(value) {
  const day = value?.day;
  const hour = value?.hour ?? 0;
  const minute = value?.minute ?? 0;
  if (!Number.isInteger(day) || day < 0 || day > 6) return null;
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  return { day, hour, minute };
}

function toPeriods(periods) {
  if (!Array.isArray(periods)) return null;
  return periods
    .map((period) => {
      const open = point(period?.open);
      if (!open) return null;
      // A place that never closes has an opening and no closing.
      if (!period.close) return { open, close: null };
      const close = point(period.close);
      return close ? { open, close } : null;
    })
    .filter(Boolean);
}

export function toPlaceHours(body) {
  return {
    closedForGood: body?.businessStatus === "CLOSED_PERMANENTLY",
    // Often sent with no periods at all, which would otherwise read as
    // "no hours" and leave a shut restaurant in the draw.
    closedForNow: body?.businessStatus === "CLOSED_TEMPORARILY",
    // The week ahead, holidays included, when Google has it; else the usual week.
    periods: toPeriods(body?.currentOpeningHours?.periods) ?? toPeriods(body?.regularOpeningHours?.periods),
    utcOffsetMinutes: Number.isInteger(body?.utcOffsetMinutes) ? body.utcOffsetMinutes : null,
    timeZone: TIME_ZONE_PATTERN.test(String(body?.timeZone?.id || "")) ? body.timeZone.id : null,
  };
}
