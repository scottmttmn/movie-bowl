import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
const fetchMock = vi.hoisted(() => vi.fn());
const departuresMock = vi.hoisted(() => vi.fn());
vi.mock("../../lib/providerLinks", () => ({ fetchProviderLinks: fetchMock }));
vi.mock("../../lib/titleDepartures", () => ({ fetchTitleDepartures: departuresMock }));
import useDrawProviderLinks from "../useDrawProviderLinks";

beforeEach(() => {
  fetchMock.mockReset().mockResolvedValue({ links: [] });
  departuresMock.mockReset().mockResolvedValue({ departures: [], links: [] });
});
describe("draw provider lookup lifecycle", () => {
  it("starts during the animation, ignores older responses and scopes results to the drawn title", async () => {
    let finishFirst;
    fetchMock.mockReturnValueOnce(new Promise((resolve) => { finishFirst = resolve; }));
    const link = { service: "Netflix", webUrl: "https://www.netflix.com/title/2" };
    const { result, rerender } = renderHook(({ bowlId, movie }) => useDrawProviderLinks(bowlId, movie), { initialProps: { bowlId: "b1", movie: null } });
    act(() => result.current.startLookup({ tmdb_id: 1 }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(1, "b1"));
    expect(result.current.providerLinks).toEqual([]);
    fetchMock.mockResolvedValue({ links: [link] });
    act(() => result.current.startLookup({ tmdb_id: 2 }));
    rerender({ bowlId: "b1", movie: { tmdb_id: 2 } });
    await waitFor(() => expect(result.current.providerLinks).toEqual([link]));
    await act(async () => { finishFirst({ links: [{ service: "wrong" }] }); });
    expect(result.current.providerLinks).toEqual([link]);
    rerender({ bowlId: "b2", movie: null });
    expect(result.current.providerLinks).toEqual([]);
  });

  it("looks up restored TV draws and retries a re-draw of the same title", async () => {
    const { result, rerender } = renderHook(({ movie }) => useDrawProviderLinks("b1", movie), { initialProps: { movie: { tmdb_id: 1 } } });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    rerender({ movie: null });
    act(() => result.current.startLookup({ tmdb_id: 1 }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("adds Movie of the Night's links after Watchmode's, for services it covers", async () => {
    const netflix = { service: "Netflix", type: "sub", webUrl: "https://www.netflix.com/title/3" };
    const kanopy = { service: "Kanopy", type: "free", webUrl: "https://www.kanopy.com/en/product/3" };
    fetchMock.mockResolvedValue({ links: [netflix] });
    departuresMock.mockResolvedValue({ departures: [], links: [kanopy] });
    const { result } = renderHook(() => useDrawProviderLinks("b1", { tmdb_id: 3 }, ["Kanopy", "Netflix"]));
    await waitFor(() => expect(result.current.providerLinks).toEqual([netflix, kanopy]));
    expect(departuresMock).toHaveBeenCalledWith(3, "Kanopy|Netflix", { bowlId: "b1" });
  });

  it("still answers with Watchmode's links when the other lookup fails or does not apply", async () => {
    const netflix = { service: "Netflix", type: "sub", webUrl: "https://www.netflix.com/title/4" };
    fetchMock.mockResolvedValue({ links: [netflix] });
    departuresMock.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useDrawProviderLinks("b1", { tmdb_id: 4 }, ["Netflix"]));
    await waitFor(() => expect(result.current.providerLinks).toEqual([netflix]));
    const other = renderHook(() => useDrawProviderLinks("b1", { tmdb_id: 4 }, ["Hoopla"]));
    await waitFor(() => expect(other.result.current.providerLinks).toEqual([netflix]));
    expect(departuresMock).toHaveBeenCalledTimes(1);
  });

  it("shows Watchmode's links without waiting for a slow departure lookup", async () => {
    const netflix = { service: "Netflix", type: "sub", webUrl: "https://www.netflix.com/title/5" };
    const kanopy = { service: "Kanopy", type: "free", webUrl: "https://www.kanopy.com/en/product/5" };
    let finishDepartures;
    fetchMock.mockResolvedValue({ links: [netflix] });
    departuresMock.mockReturnValue(new Promise((resolve) => { finishDepartures = resolve; }));
    const { result } = renderHook(() => useDrawProviderLinks("b1", { tmdb_id: 5 }, ["Kanopy", "Netflix"]));
    await waitFor(() => expect(result.current.providerLinks).toEqual([netflix]));
    await act(async () => { finishDepartures({ departures: [], links: [kanopy] }); });
    expect(result.current.providerLinks).toEqual([netflix, kanopy]);
  });
});
