import { describe, expect, it } from "vitest";
import {
  countSlips,
  describeSlipLink,
  getBowlKindWords,
  getBowlTags,
  isAnythingKind,
  isRestaurantKind,
  isSlipKind,
  normalizeBowlEmoji,
  normalizeSlipLink,
  describeOpenStatus,
  filterRestaurantSlips,
  getCuisineChoices,
  getRestaurantDirectionsUrl,
  inBowlWords,
  normalizeBowlKind,
  normalizeCuisine,
} from "../restaurants";

describe("restaurant helpers", () => {
  it("treats anything unknown as a movie bowl, so a newer kind cannot break an older client", () => {
    expect(normalizeBowlKind("restaurants")).toBe("restaurants");
    expect(normalizeBowlKind(undefined)).toBe("movies");
    expect(normalizeBowlKind("games")).toBe("movies");
  });

  it("tidies a cuisine and keeps an empty one out of the table", () => {
    expect(normalizeCuisine("  Thai   food ")).toBe("Thai food");
    expect(normalizeCuisine("   ")).toBeNull();
    expect(normalizeCuisine("x".repeat(60))).toHaveLength(40);
  });

  it("opens the exact place when Google gave one, and searches by name otherwise", () => {
    const byName = new URL(getRestaurantDirectionsUrl({ title: "Great Dragon" }));
    expect(byName.searchParams.get("query")).toBe("Great Dragon");
    expect(byName.searchParams.has("query_place_id")).toBe(false);
    const byPlace = new URL(getRestaurantDirectionsUrl({ title: "La Rana", place_id: "ChIJ1" }));
    expect(byPlace.searchParams.get("query_place_id")).toBe("ChIJ1");
    expect(getRestaurantDirectionsUrl({ title: " " })).toBeNull();
  });

  it("counts in the bowl's own word", () => {
    expect(countSlips("restaurants", 1)).toBe("1 restaurant");
    expect(countSlips("movies", 3)).toBe("3 movies");
  });

  it("offers only the cuisines or tags the bowl holds: chips in the add sheet's order, its own alphabetically, Other last", () => {
    const slips = [{ cuisine: "Thai" }, { cuisine: "Pizza" }, { cuisine: "Ramen" }, { cuisine: null }, { cuisine: "Pizza" }, { cuisine: "At home" }];
    expect(getCuisineChoices(slips)).toEqual(["Pizza", "Thai", "At home", "Ramen", "Other"]);
    expect(getCuisineChoices(null)).toEqual([]);
  });

  it("leaves out only the cuisines named, so one added later is in the draw", () => {
    const slips = [
      { id: 1, cuisine: "Pizza" },
      { id: 2, cuisine: "Thai" },
      { id: 3, cuisine: "Ramen" },
      { id: 4, cuisine: "Mexican" },
    ];
    expect(filterRestaurantSlips(slips, null)).toBe(slips);
    expect(filterRestaurantSlips(slips, { excluded: ["Thai", "Other"] }).map((slip) => slip.id)).toEqual([1, 3, 4]);
    expect(filterRestaurantSlips([...slips, { id: 5, cuisine: null }], { excluded: ["Ramen", "Other"] }).map((slip) => slip.id)).toEqual([1, 2, 4]);
  });

  it("reads movie copy in a restaurant bowl's word and leaves a movie bowl's alone", () => {
    expect(inBowlWords("restaurants", "One of their movies")).toBe("One of their restaurants");
    expect(inBowlWords("restaurants", "Random movie, more titles")).toBe("Random restaurant, more restaurants");
    expect(inBowlWords("restaurants", "Movie night")).toBe("Restaurant night");
    expect(inBowlWords("restaurants", "Welcome to Movie Bowl. This bowl draws title-first."))
      .toBe("Welcome to Movie Bowl. This bowl draws title-first.");
    expect(inBowlWords("movies", "One of their movies")).toBe("One of their movies");
    expect(inBowlWords("restaurants", null)).toBeNull();
  });

  it("reads Google's hours on the restaurant's own clock", () => {
    // 7:30 PM in Decorah (UTC-6) on Sunday, November 8.
    const now = Date.parse("2026-11-09T01:30:00Z");
    const central = { utcOffsetMinutes: -360 };
    expect(describeOpenStatus({ ...central, openNow: true, nextCloseTime: "2026-11-09T03:00:00Z" }, now))
      .toEqual({ tone: "open", text: "Open until 9 PM" });
    expect(describeOpenStatus({ ...central, openNow: true, nextCloseTime: "2026-11-09T07:30:00Z" }, now).text)
      .toBe("Open until 1:30 AM");
    expect(describeOpenStatus({ ...central, openNow: false, nextOpenTime: "2026-11-09T02:00:00Z" }, now).text)
      .toBe("Closed · opens 8 PM");
    expect(describeOpenStatus({ ...central, openNow: false, nextOpenTime: "2026-11-09T17:00:00Z" }, now).text)
      .toBe("Closed · opens tomorrow 11 AM");
    expect(describeOpenStatus({ ...central, openNow: false, nextOpenTime: "2026-11-11T17:00:00Z" }, now).text)
      .toBe("Closed · opens Wed 11 AM");
    expect(describeOpenStatus({ openNow: true }, now).text).toBe("Open now");
    // Saturday, March 13, 2027: Chicago is still on UTC-6, and springs forward
    // overnight, so Sunday's 15:00 UTC opening is 10 AM there, not 9.
    const beforeSpring = Date.parse("2027-03-14T01:00:00Z");
    expect(describeOpenStatus(
      { openNow: false, nextOpenTime: "2027-03-14T15:00:00Z", utcOffsetMinutes: -360, timeZone: "America/Chicago" },
      beforeSpring
    ).text).toBe("Closed · opens tomorrow 10 AM");
    expect(describeOpenStatus({ closedForGood: true, openNow: false }, now))
      .toEqual({ tone: "gone", text: "Closed for good" });
    expect(describeOpenStatus({ openNow: null }, now)).toBeNull();
    expect(describeOpenStatus(null)).toBeNull();
  });

  it("tells the three kinds apart, and reads anything unknown as movies", () => {
    expect(normalizeBowlKind("anything")).toBe("anything");
    expect(normalizeBowlKind("games")).toBe("movies");
    expect([isSlipKind("movies"), isSlipKind("restaurants"), isSlipKind("anything")]).toEqual([false, true, true]);
    expect([isRestaurantKind("anything"), isAnythingKind("anything"), isAnythingKind("restaurants")]).toEqual([false, true, false]);
  });

  it("names an anything bowl's slips as slips", () => {
    expect(getBowlKindWords("anything")).toMatchObject({ mine: "My Slips", drawn: "Drawn", add: "Add a slip" });
    expect(countSlips("anything", 1)).toBe("1 slip");
    expect(inBowlWords("anything", "Random movie, more titles")).toBe("Random slip, more slips");
    expect(inBowlWords("anything", "Title-first in Movie Bowl")).toBe("Title-first in Movie Bowl");
  });

  it("keeps a picked emoji and falls back to the first one for nothing or too much", () => {
    expect(normalizeBowlEmoji("\u{1F3B2}")).toBe("\u{1F3B2}");
    expect(normalizeBowlEmoji(" ")).toBe("\u2728");
    expect(normalizeBowlEmoji("x".repeat(17))).toBe("\u2728");
  });

  it("offers every tag the bowl's slips carry, drawn ones included, once each", () => {
    expect(getBowlTags([{ cuisine: "Out" }, { cuisine: " At home " }, { cuisine: "Out" }, { cuisine: null }])).toEqual(["At home", "Out"]);
    expect(getBowlTags(null)).toEqual([]);
  });

  it("keeps only web links, adding https to a bare domain", () => {
    expect(normalizeSlipLink(" claywork.example/night ")).toBe("https://claywork.example/night");
    expect(normalizeSlipLink("http://example.com")).toBe("http://example.com/");
    expect(normalizeSlipLink("javascript:alert(1)")).toBeNull();
    expect(normalizeSlipLink("data:text/html,hi")).toBeNull();
    expect(normalizeSlipLink("localhost")).toBeNull();
    expect(normalizeSlipLink("")).toBeNull();
    expect(normalizeSlipLink(`https://example.com/${"a".repeat(2048)}`)).toBeNull();
  });

  it("turns a Maps link into Directions and any other link into its site's name", () => {
    expect(describeSlipLink("https://maps.app.goo.gl/abc")).toMatchObject({ kind: "directions", label: "Directions" });
    expect(describeSlipLink("https://www.google.com/maps/place/La+Rana")).toMatchObject({ kind: "directions" });
    expect(describeSlipLink("https://maps.apple.com/?q=pizza")).toMatchObject({ kind: "directions" });
    expect(describeSlipLink("https://www.google.com/search?q=maps")).toMatchObject({ kind: "website", label: "google.com" });
    expect(describeSlipLink("https://www.claywork.example/night")).toMatchObject({ kind: "website", label: "claywork.example", href: "https://www.claywork.example/night" });
    expect(describeSlipLink("javascript:alert(1)")).toBeNull();
  });
});
