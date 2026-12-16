import { describe, expect, it } from "vitest";
import { getRatingRange, getRatingsInRange, ratingLadderStep } from "../movieRatings";
import { buildDrawFiltersFromSettings, normalizeDefaultDrawSettings } from "../drawSettings";
import { buildTvDrawOptions } from "../../tv/utils/drawOptions";

describe("the rating ladder", () => {
  it("folds NC-17 into the top step", () => {
    expect(ratingLadderStep("NC-17")).toBe(3);
    expect(ratingLadderStep("R")).toBe(3);
    expect(ratingLadderStep("PG-13")).toBe(2);
    expect(ratingLadderStep("TV-MA")).toBe(-1);
  });

  it("turns a range into the ratings it keeps, NC-17 riding along with R", () => {
    expect(getRatingsInRange(0, 2)).toEqual(["G", "PG", "PG-13"]);
    expect(getRatingsInRange(1, 3)).toEqual(["PG", "PG-13", "R", "NC-17"]);
    expect(getRatingsInRange(2, 1)).toEqual(["PG", "PG-13"]);
  });

  it("reads a saved selection as the span it covers, and nothing saved as all", () => {
    expect(getRatingRange(["PG-13", "PG"])).toEqual({ low: 1, high: 2 });
    expect(getRatingRange(["G", "R"])).toEqual({ low: 0, high: 3 });
    expect(getRatingRange(["NC-17"])).toEqual({ low: 3, high: 3 });
    expect(getRatingRange([])).toEqual({ low: 0, high: 3 });
  });
});

describe("saved rating and genre settings", () => {
  it("fills a hole the old chips could leave, so every surface draws the same range", () => {
    expect(normalizeDefaultDrawSettings({ selectedRatings: ["G", "R"] }).selectedRatings)
      .toEqual(["G", "PG", "PG-13", "R", "NC-17"]);
    expect(normalizeDefaultDrawSettings({ selectedRatings: ["PG", "PG-13"] }).selectedRatings)
      .toEqual(["PG", "PG-13"]);
  });

  it("keeps skipped genres, and drops them beside an only list, which wins", () => {
    expect(normalizeDefaultDrawSettings({ skippedGenres: [" Horror ", "Horror", ""] }).skippedGenres)
      .toEqual(["Horror"]);
    expect(normalizeDefaultDrawSettings({ selectedGenres: ["Comedy"], skippedGenres: ["Horror"] }).skippedGenres)
      .toEqual([]);
    expect(normalizeDefaultDrawSettings({}).skippedGenres).toEqual([]);
  });

  it("carries skipped genres into the draw filters the phone and the TV read", () => {
    const settings = { skippedGenres: ["Horror"] };
    expect(buildDrawFiltersFromSettings(settings, { availableGenres: ["Comedy", "Horror"] }).genreFilter)
      .toMatchObject({ allowedGenres: ["Comedy", "Horror"], excludedGenres: ["Horror"] });
    expect(buildTvDrawOptions(normalizeDefaultDrawSettings(settings), [], ["Comedy", "Horror"]).genreFilter)
      .toMatchObject({ allowedGenres: ["Comedy", "Horror"], excludedGenres: ["Horror"] });
    expect(buildTvDrawOptions({ selectedGenres: ["Comedy"], skippedGenres: ["Horror"] }, [], ["Comedy", "Horror"]).genreFilter)
      .toMatchObject({ allowedGenres: ["Comedy"], excludedGenres: [] });
  });
});
