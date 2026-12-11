import { afterEach, describe, expect, it } from "vitest";
import {
  applyFinishBy,
  endsAtForLength,
  finishByChoices,
  formatFinishTime,
  liveFinishBy,
  minutesUntil,
  nextFinishBy,
  readFinishBy,
  writeFinishBy,
} from "../finishBy";

// Local times, so the clock faces read the same in any time zone.
const at = (hours, minutes) => new Date(2026, 0, 15, hours, minutes).getTime();
const NOW = at(20, 5);

describe("finishBy", () => {
  afterEach(() => window.localStorage.clear());

  it("offers the first half hour with room for a short feature, then the next three", () => {
    expect(finishByChoices(NOW).map(formatFinishTime)).toEqual(["10:00", "10:30", "11:00", "11:30"]);
    // On the half hour itself, that half hour is the first.
    expect(finishByChoices(at(20, 30)).map(formatFinishTime)).toEqual(["10:00", "10:30", "11:00", "11:30"]);
    expect(finishByChoices(at(20, 31)).map(formatFinishTime)).toEqual(["10:30", "11:00", "11:30", "12:00"]);
  });

  it("rounds to half hours on the local clock where the zone is offset by a quarter hour", () => {
    const zone = process.env.TZ;
    process.env.TZ = "Asia/Kathmandu";
    try {
      const evening = new Date(2026, 0, 15, 20, 5).getTime();
      expect(new Date(evening).getTimezoneOffset()).toBe(-345);
      expect(finishByChoices(evening).map(formatFinishTime)).toEqual(["10:00", "10:30", "11:00", "11:30"]);
      expect(nextFinishBy(evening, null)).toBe(new Date(2026, 0, 15, 22, 0).getTime());
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it("puts a limit that ends between the half hours in place of the nearest one", () => {
    // Two hours from 8:05 ends at 10:05, nearest 10:00.
    expect(finishByChoices(NOW, at(22, 5)).map(formatFinishTime)).toEqual(["10:05", "10:30", "11:00", "11:30"]);
    // An hour ends before the row starts and still shows, first.
    expect(finishByChoices(NOW, at(21, 5)).map(formatFinishTime)).toEqual(["9:05", "10:30", "11:00", "11:30"]);
    // A time already on the row changes nothing.
    expect(finishByChoices(NOW, at(22, 30))).toEqual(finishByChoices(NOW));
  });

  it("reads a time as the longest movie that ends by it, and a length as the time it ends", () => {
    expect(minutesUntil(at(22, 30), NOW)).toBe(145);
    expect(minutesUntil(at(22, 30), at(22, 31))).toBe(0);
    expect(endsAtForLength(120, NOW)).toBe(at(22, 5));
    // No limit, or none to speak of, has no end time.
    expect(endsAtForLength(500, NOW)).toBeNull();
    expect(endsAtForLength(0, NOW)).toBeNull();
  });

  it("stands in for the longest length, and wins over a shortest length it falls under", () => {
    expect(applyFinishBy({ minMinutes: 60, maxMinutes: 500 }, null)).toEqual({ minMinutes: 60, maxMinutes: 500 });
    expect(applyFinishBy({ minMinutes: 60, maxMinutes: 120 }, 145)).toEqual({ minMinutes: 60, maxMinutes: 145 });
    expect(applyFinishBy({ minMinutes: 90, maxMinutes: 500 }, 40)).toEqual({ minMinutes: 40, maxMinutes: 40 });
    // The last minute still limits: zero would mean no limit to the draw.
    expect(applyFinishBy({ minMinutes: 0, maxMinutes: 500 }, 0)).toEqual({ minMinutes: 0, maxMinutes: 1 });
  });

  it("walks a remote from none along the half hours and back to none", () => {
    const walk = [null];
    for (let press = 0; press < 5; press += 1) walk.push(nextFinishBy(NOW, walk.at(-1)));
    expect(walk.map((time) => (time ? formatFinishTime(time) : "any"))).toEqual(["any", "10:00", "10:30", "11:00", "11:30", "any"]);
    // From an account's two hours (10:05), the next press is the next half hour.
    expect(formatFinishTime(nextFinishBy(NOW, at(22, 5)))).toBe("10:30");
  });

  it("is kept per account and bowl, and lets go once the time has passed", () => {
    writeFinishBy("user-1", "bowl-1", at(22, 30));
    expect(readFinishBy("user-1", "bowl-1", NOW)).toBe(at(22, 30));
    expect(readFinishBy("user-1", "bowl-2", NOW)).toBeNull();
    expect(readFinishBy("user-2", "bowl-1", NOW)).toBeNull();
    expect(readFinishBy("user-1", "bowl-1", at(22, 30))).toBeNull();
    writeFinishBy("user-1", "bowl-1", null);
    expect(window.localStorage.length).toBe(0);
  });

  it("ignores a time further off than an evening, and anything unreadable", () => {
    expect(liveFinishBy(NOW + 13 * 60 * 60 * 1000, NOW)).toBeNull();
    expect(liveFinishBy("soon", NOW)).toBeNull();
    window.localStorage.setItem("movieBowl.finishBy.v1:user-1:bowl-1", "{not json");
    expect(readFinishBy("user-1", "bowl-1", NOW)).toBeNull();
  });

  it("names the time the way people say it", () => {
    expect(formatFinishTime(at(22, 30))).toBe("10:30");
    expect(formatFinishTime(at(0, 5))).toBe("12:05");
    expect(formatFinishTime(null)).toBe("");
  });
});
