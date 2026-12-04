import { describe, expect, it } from "vitest";
import { describeStreamingMatch } from "../streamingMatchSummary";

describe("describeStreamingMatch", () => {
  it("states the count without claiming a filter when prioritizing is off", () => {
    const summary = describeStreamingMatch({ matchCount: 8, isPrioritized: false });

    expect(summary.tone).toBe("idle");
    expect(summary.text).toBe("8 on your services");
    expect(summary.label).toMatch(/not filtered by them/i);
  });

  it("reports the ranked pool rather than every match", () => {
    const summary = describeStreamingMatch({
      matchCount: 8,
      topService: "Netflix",
      topServiceCount: 5,
      isPrioritized: true,
      useServiceRank: true,
    });

    expect(summary.tone).toBe("active");
    expect(summary.text).toBe("Favoring 5 on Netflix");
  });

  it("reports every match when ranking is off", () => {
    const summary = describeStreamingMatch({
      matchCount: 8,
      topService: "Netflix",
      topServiceCount: 5,
      isPrioritized: true,
      useServiceRank: false,
    });

    expect(summary.text).toBe("Favoring 8 on your services");
  });

  it("warns that streaming falls back to the already-filtered eligible pool", () => {
    const summary = describeStreamingMatch({ matchCount: 0, isPrioritized: true });

    expect(summary.tone).toBe("warning");
    expect(summary.text).toBe("No service matches — using eligible pool");
    expect(summary.label).toMatch(/does not narrow the eligible pool further/i);
    expect(summary.count).toBeNull();
  });

  it("favors the movies you have in words, not as \"on I have it\"", () => {
    const summary = describeStreamingMatch({
      matchCount: 4,
      topService: "I have it",
      topServiceCount: 1,
      isPrioritized: true,
      useServiceRank: true,
    });
    expect(summary.text).toBe("Favoring 1 you have");
    expect(summary.label).toBe("The draw is favoring the 1 eligible title you have, your highest-ranked match.");
  });
});
