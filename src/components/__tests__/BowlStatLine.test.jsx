import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import BowlStatLine from "../BowlStatLine";
import { DRAW_POOL_STATUS } from "../../hooks/useDrawPoolCount";
import { STREAMING_MATCH_STATUS } from "../../utils/streamingMatchSummary";

const FULL_REACH = { totalCount: 2, reachedCount: 2, excludedNames: [] };
const SHORT_REACH = { totalCount: 2, reachedCount: 1, excludedNames: ["ana"] };

function renderLine(props = {}) {
  const handlers = {
    onRunPoolLookups: vi.fn(),
    onScanStreaming: vi.fn(),
    onOpenFilters: vi.fn(),
    onOpenMethodInfo: vi.fn(),
    onOpenPeople: vi.fn(),
  };
  render(
    <BowlStatLine
      poolStatus={DRAW_POOL_STATUS.unfiltered}
      poolCount={null}
      poolTotalCount={5}
      streamingStatus={STREAMING_MATCH_STATUS.unavailable}
      {...handlers}
      {...props}
    />
  );
  return handlers;
}

const pool = () => screen.getByRole("button", { name: /drawing from|nothing is eligible/i });

describe("BowlStatLine", () => {
  afterEach(cleanup);

  it("states the whole bowl when nothing is narrowing the draw", () => {
    const { onOpenFilters } = renderLine();

    expect(pool()).toHaveTextContent(/^5$/);
    expect(pool()).toHaveAttribute("data-tone", "idle");
    fireEvent.click(pool());
    expect(onOpenFilters).toHaveBeenCalled();
  });

  it("states the narrowed pool without making the reader do the arithmetic", () => {
    renderLine({ poolStatus: DRAW_POOL_STATUS.ready, poolCount: 3 });

    expect(pool()).toHaveTextContent(/^3$/);
    // The denominator lives behind the filters panel this segment opens.
    expect(screen.queryByText(/of 5/)).not.toBeInTheDocument();
    expect(pool()).toHaveAttribute("data-tone", "active");
  });

  it("names the service when ranked prioritization narrows the pool further", () => {
    renderLine({
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 5,
      streamingStatus: STREAMING_MATCH_STATUS.ready,
      streamingMatchCount: 3,
      streamingTopService: "Netflix",
      streamingTopServiceCount: 2,
      isPrioritized: true,
      useServiceRank: true,
    });

    // The eligible count and the streaming tally were the same number printed
    // twice; prioritization owns it, so it appears once.
    expect(pool()).toHaveTextContent(/^2 on Netflix$/);
    expect(screen.queryByText(/favoring/i)).not.toBeInTheDocument();
  });

  it("says \"you have\" when the movies you have are what the draw favors", () => {
    renderLine({
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 5,
      streamingStatus: STREAMING_MATCH_STATUS.ready,
      streamingMatchCount: 3,
      streamingTopService: "I have it",
      streamingTopServiceCount: 2,
      isPrioritized: true,
      useServiceRank: true,
    });

    expect(pool()).toHaveTextContent(/^2 you have$/);
    expect(pool()).toHaveAccessibleName("Drawing from 2 titles you have. Open draw filters.");
  });

  it("names a single title in the singular", () => {
    renderLine({ poolStatus: DRAW_POOL_STATUS.ready, poolCount: 1 });
    expect(screen.getByRole("button", { name: "Drawing from 1 title. Open draw filters." })).toBeInTheDocument();

    cleanup();
    renderLine({
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 3,
      streamingStatus: STREAMING_MATCH_STATUS.ready,
      streamingMatchCount: 1,
      streamingTopService: "Netflix",
      streamingTopServiceCount: 1,
      isPrioritized: true,
      useServiceRank: true,
    });
    expect(screen.getByRole("button", { name: "Drawing from 1 title on Netflix. Open draw filters." })).toBeInTheDocument();
  });

  it("uses every matching service when ranking is off", () => {
    renderLine({
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 5,
      streamingStatus: STREAMING_MATCH_STATUS.ready,
      streamingMatchCount: 3,
      streamingTopService: "Netflix",
      streamingTopServiceCount: 2,
      isPrioritized: true,
      useServiceRank: false,
    });

    expect(pool()).toHaveTextContent(/^3$/);
    expect(pool()).not.toHaveTextContent("Netflix");
  });

  it("keeps the eligible pool when prioritization matches nothing", () => {
    renderLine({
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 4,
      streamingStatus: STREAMING_MATCH_STATUS.ready,
      streamingMatchCount: 0,
      isPrioritized: true,
    });

    expect(pool()).toHaveTextContent(/^4$/);
  });

  it("ignores an unprioritized streaming tally, which narrows nothing", () => {
    renderLine({
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 4,
      streamingStatus: STREAMING_MATCH_STATUS.ready,
      streamingMatchCount: 3,
      isPrioritized: false,
    });

    expect(pool()).toHaveTextContent(/^4$/);
    expect(screen.queryByText(/on your services/i)).not.toBeInTheDocument();
  });

  it("warns rather than reporting a pool of nothing", () => {
    renderLine({ poolStatus: DRAW_POOL_STATUS.ready, poolCount: 0 });

    const segment = screen.getByRole("button", { name: /nothing is eligible/i });
    expect(segment).toHaveTextContent("Nothing to draw");
    expect(segment).toHaveAttribute("data-tone", "warning");
  });

  it("shows excluded people as a ratio that opens the people", () => {
    const { onOpenPeople } = renderLine({
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 3,
      showContributorReach: true,
      contributorReach: SHORT_REACH,
    });

    const reach = screen.getByRole("button", { name: /only 1 of 2 people have a movie in the draw/i });
    expect(reach).toHaveTextContent("1/2");
    expect(reach).toHaveAttribute("data-tone", "warning");
    // The pool turns amber too: the count is honest but the draw is not reaching
    // everyone, which is the thing worth stopping for.
    expect(pool()).toHaveAttribute("data-tone", "warning");
    fireEvent.click(reach);
    expect(onOpenPeople).toHaveBeenCalled();
  });

  it("says nothing about people when everyone is represented", () => {
    renderLine({
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 3,
      showContributorReach: true,
      contributorReach: FULL_REACH,
    });

    expect(screen.queryByRole("button", { name: /people have a movie/i })).not.toBeInTheDocument();
    expect(pool()).toHaveAttribute("data-tone", "active");
  });

  it("keeps the manual filter preview as an action", () => {
    const { onRunPoolLookups } = renderLine({ poolStatus: DRAW_POOL_STATUS.manual });

    fireEvent.click(screen.getByRole("button", { name: /preview filter matches/i }));
    expect(onRunPoolLookups).toHaveBeenCalled();
  });



  // A bowl whose movies have not arrived has a total of zero, which is also
  // what an empty bowl looks like. Pending must not say "Nothing to draw".
  it("shows previews first as a camera and its count, which opens the filters", () => {
    const { onOpenFilters } = renderLine({ previewCount: 2 });

    const mark = screen.getByRole("button", { name: "Previews first: up to 2 previews. Open draw filters." });
    expect(mark).toHaveTextContent(/^2$/);
    expect(mark).toHaveAttribute("data-tone", "active");
    fireEvent.click(mark);
    expect(onOpenFilters).toHaveBeenCalled();
  });

  it("says nothing about previews while they are off or the line is still unknown", () => {
    renderLine({ previewCount: 0 });
    expect(screen.queryByRole("button", { name: /^previews first/i })).not.toBeInTheDocument();
    cleanup();

    renderLine({ previewCount: 3, isPending: true, poolTotalCount: 0 });
    expect(screen.queryByRole("button", { name: /^previews first/i })).not.toBeInTheDocument();
  });

  it("claims no count while the answer is pending and nothing is remembered", () => {
    renderLine({ isPending: true, poolTotalCount: 0 });

    expect(screen.queryByRole("button", { name: /drawing from|nothing is eligible/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /how this bowl picks/i })).toBeInTheDocument();
  });

  it("holds the remembered answer while pending instead of the interim inputs", () => {
    renderLine({
      isPending: true,
      poolTotalCount: 5,
      remembered: {
        pool: { kind: "count", count: 2, service: "Netflix", tone: "active" },
        reach: { reachedCount: 1, totalCount: 2 },
      },
    });

    expect(pool()).toHaveTextContent(/^2 on Netflix$/);
    expect(screen.getByRole("button", { name: /only 1 of 2 people/i })).toHaveTextContent("1/2");
  });

  it("always offers the explanation", () => {
    const { onOpenMethodInfo } = renderLine();

    fireEvent.click(screen.getByRole("button", { name: /how this bowl picks/i }));
    expect(onOpenMethodInfo).toHaveBeenCalled();
  });

  it("counts the bowl's members beside the pool and swaps to the ratio when someone is left out", () => {
    const { onOpenPeople } = renderLine({ memberCount: 3 });
    const people = screen.getByRole("button", { name: "3 people in this bowl. See who." });
    expect(people).toHaveTextContent(/^3$/);
    expect(people.querySelector("[data-member-count]")).toHaveAttribute("data-member-count", "3");
    fireEvent.click(people);
    expect(onOpenPeople).toHaveBeenCalled();

    cleanup();
    renderLine({
      memberCount: 3,
      poolStatus: DRAW_POOL_STATUS.ready,
      poolCount: 3,
      showContributorReach: true,
      contributorReach: SHORT_REACH,
    });
    // One people readout at a time: the warning replaces the member count.
    expect(screen.queryByRole("button", { name: /people in this bowl/i })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /only 1 of 2 people/i })).toBeInTheDocument();
  });

  it("puts the bowl's method slip where the explanation opens", () => {
    const { onOpenMethodInfo } = renderLine({ drawMethod: "rotation" });

    const slip = screen.getByRole("button", { name: "How this bowl picks: Contributor rotation" });
    expect(slip.querySelector("svg")).toHaveAttribute("data-method", "rotation");
    fireEvent.click(slip);
    expect(onOpenMethodInfo).toHaveBeenCalled();
  });
});
