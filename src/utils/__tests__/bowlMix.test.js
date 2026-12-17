import { describe, expect, it } from "vitest";
import { filterActiveMixMovies, getMixJoinUrl, isMixCopy, mixGuestKey, summarizeOwnMovies } from "../bowlMix";

describe("filterActiveMixMovies", () => {
  const movies = [
    { id: "own", added_by: "u1" },
    { id: "sam", added_by: "sam", mix_guest_id: "sam" },
    { id: "jo", added_by: "jo", mix_guest_id: "jo" },
  ];

  it("keeps the bowl's own slips and the copies of friends still here", () => {
    expect(filterActiveMixMovies(movies, ["sam"]).map((movie) => movie.id)).toEqual(["own", "sam"]);
  });

  it("drops nothing before the mix has been read", () => {
    expect(filterActiveMixMovies(movies, null)).toHaveLength(3);
  });

  it("drops every copy once everyone has gone home", () => {
    expect(filterActiveMixMovies(movies, []).map((movie) => movie.id)).toEqual(["own"]);
  });
});

describe("one-night mix helpers", () => {
  it("tells a copy from a slip and keys a friend like a member", () => {
    expect(isMixCopy({ mix_guest_id: "sam" })).toBe(true);
    expect(isMixCopy({ added_by: "sam" })).toBe(false);
    expect(mixGuestKey("sam")).toBe("user:sam");
  });

  it("builds the address the code and Share link carry", () => {
    expect(getMixJoinUrl("ab c", "https://moviebowl.app")).toBe("https://moviebowl.app/mix/ab%20c");
  });
});

describe("summarizeOwnMovies", () => {
  const rows = [
    { id: "1", bowl_id: "a", tmdb_id: 11, title: "Heat" },
    { id: "2", bowl_id: "b", tmdb_id: 11, title: "Heat" },
    { id: "3", bowl_id: "b", tmdb_id: -4, title: "Something Scary " },
    { id: "4", bowl_id: "a", tmdb_id: -9, title: "something scary" },
  ];

  it("counts each bowl's titles and brings one of each across the bowls chosen", () => {
    const summary = summarizeOwnMovies(rows, ["a", "b"]);
    expect(summary.countFor("a")).toBe(2);
    expect(summary.countFor("b")).toBe(2);
    expect(summary.countFor("z")).toBe(0);
    expect(summary.titles.map((row) => row.id)).toEqual(["1", "3"]);
  });

  it("brings only what the chosen bowls hold", () => {
    expect(summarizeOwnMovies(rows, ["b"]).titles.map((row) => row.id)).toEqual(["2", "3"]);
    expect(summarizeOwnMovies(rows, []).titles).toEqual([]);
  });
});
