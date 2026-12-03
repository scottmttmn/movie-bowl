import { describe, expect, it } from "vitest";
import {
  countSlips,
  describeSlipLink,
  filterSlipsByTag,
  getBowlKindWords,
  getBowlTags,
  getTagChoices,
  inBowlWords,
  isSlipKind,
  normalizeBowlEmoji,
  normalizeBowlKind,
  normalizeSlipLink,
  normalizeTag,
} from "../slips";

describe("slip helpers", () => {
  it("tells the two kinds apart, and reads anything unknown as movies, so a newer kind cannot break an older client", () => {
    expect(normalizeBowlKind("anything")).toBe("anything");
    expect(normalizeBowlKind(undefined)).toBe("movies");
    expect(normalizeBowlKind("restaurants")).toBe("movies");
    expect([isSlipKind("movies"), isSlipKind("anything"), isSlipKind("games")]).toEqual([false, true, false]);
  });

  it("tidies a tag and keeps an empty one out of the table", () => {
    expect(normalizeTag("  At   home ")).toBe("At home");
    expect(normalizeTag("   ")).toBeNull();
    expect(normalizeTag("x".repeat(60))).toHaveLength(40);
  });

  it("counts in the bowl's own word", () => {
    expect(countSlips("anything", 1)).toBe("1 slip");
    expect(countSlips("movies", 3)).toBe("3 movies");
  });

  it("offers only the tags the bowl holds, alphabetically, Other last", () => {
    const slips = [{ cuisine: "Out" }, { cuisine: "At home" }, { cuisine: null }, { cuisine: "Out" }];
    expect(getTagChoices(slips)).toEqual(["At home", "Out", "Other"]);
    expect(getTagChoices([{ cuisine: "Out" }])).toEqual(["Out"]);
    expect(getTagChoices(null)).toEqual([]);
  });

  it("leaves out only the tags named, so one added later is in the draw", () => {
    const slips = [
      { id: 1, cuisine: "Out" },
      { id: 2, cuisine: "At home" },
      { id: 3, cuisine: "Pizza" },
      { id: 4, cuisine: null },
    ];
    expect(filterSlipsByTag(slips, null)).toBe(slips);
    expect(filterSlipsByTag(slips, { excluded: ["At home", "Other"] }).map((slip) => slip.id)).toEqual([1, 3]);
    expect(filterSlipsByTag(slips, { excluded: ["Out"] }).map((slip) => slip.id)).toEqual([2, 3, 4]);
  });

  it("reads movie copy in a slip bowl's word and leaves a movie bowl's alone", () => {
    expect(getBowlKindWords("anything")).toMatchObject({ mine: "My Slips", drawn: "Drawn", add: "Add a slip" });
    expect(inBowlWords("anything", "One of their movies")).toBe("One of their slips");
    expect(inBowlWords("anything", "Random movie, more titles")).toBe("Random slip, more slips");
    expect(inBowlWords("anything", "Movie night")).toBe("Slip night");
    expect(inBowlWords("anything", "Welcome to Movie Bowl. This bowl draws title-first."))
      .toBe("Welcome to Movie Bowl. This bowl draws title-first.");
    expect(inBowlWords("movies", "One of their movies")).toBe("One of their movies");
    expect(inBowlWords("anything", null)).toBeNull();
  });

  it("keeps a picked emoji and falls back to the first one for nothing or too much", () => {
    expect(normalizeBowlEmoji("\u{1F3B2}")).toBe("\u{1F3B2}");
    expect(normalizeBowlEmoji(" ")).toBe("✨");
    expect(normalizeBowlEmoji("x".repeat(17))).toBe("✨");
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

  it("gives a restaurant the migration converted its Directions button", () => {
    // The link the migration writes for a restaurant found through Google.
    const converted = "https://www.google.com/maps/search/?api=1&query=Great%20Dragon&query_place_id=ChIJ1";
    expect(describeSlipLink(converted)).toEqual({ kind: "directions", label: "Directions", href: converted });
  });
});
