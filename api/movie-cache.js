import deleteAccount from "./_lib/deleteAccount.js";
import sendFeedback from "./_lib/sendFeedback.js";
import lookupProviderLinks from "./_lib/lookupProviderLinks.js";
import starterPackCandidates, { starterPackPeople } from "./_lib/starterPackCandidates.js";
import warmFilterMetadata from "./_lib/warmFilterMetadata.js";
import lookupTitleDepartures from "./_lib/lookupTitleDepartures.js";
import searchPlaces from "./_lib/placesSearch.js";
import placeDetails from "./_lib/placeDetails.js";
import placeHours from "./_lib/placeHours.js";
import filterMetadataHealth from "./_lib/filterMetadataHealth.js";

// Public URLs are rewritten here to stay within Vercel Hobby's
// twelve-function limit. Each handler keeps its own authorization checks.
export default async function handler(req, res) {
  if (req.query?.action === "title-departures") {
    return lookupTitleDepartures(req, res);
  }
  if (req.query?.action === "account-delete") {
    return deleteAccount(req, res);
  }
  if (req.query?.action === "provider-links") {
    return lookupProviderLinks(req, res);
  }
  if (req.query?.action === "warm-filter-metadata") {
    return warmFilterMetadata(req, res);
  }
  if (req.query?.action === "starter-pack-candidates") {
    return starterPackCandidates(req, res);
  }
  if (req.query?.action === "starter-pack-people") {
    return starterPackPeople(req, res);
  }
  if (req.query?.action === "feedback") {
    return sendFeedback(req, res);
  }
  if (req.query?.action === "places-search") {
    return searchPlaces(req, res);
  }
  if (req.query?.action === "place-details") {
    return placeDetails(req, res);
  }
  if (req.query?.action === "place-hours") {
    return placeHours(req, res);
  }
  if (req.query?.action === "filter-metadata-health") {
    return filterMetadataHealth(req, res);
  }
  res.status(404).json({ error: "Not found" });
}
