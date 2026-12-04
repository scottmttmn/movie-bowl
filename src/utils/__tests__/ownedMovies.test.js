import { describe, expect, it } from "vitest";
import {
  OWNED_SERVICE,
  OWNED_SERVICE_LOGO_URL,
  describeServicePlace,
  getServiceLogoUrl,
  isOwnedService,
  withOwnedProviderNames,
  withOwnedService,
} from "../ownedMovies";

const tmdbAnswer = () => ({
  region: "US",
  providers: ["Netflix"],
  providerLogos: { Netflix: "/n.jpg" },
  availability: { subscription: [{ id: 8, name: "Netflix" }], rent: [{ id: 2, name: "Apple TV Store" }] },
  status: "ready",
});

describe("withOwnedService", () => {
  it("leaves an unmarked movie's answer exactly as it was", () => {
    const answer = tmdbAnswer();
    expect(withOwnedService(answer, false)).toBe(answer);
  });

  it("puts \"I have it\" first among the services that carry a marked movie", () => {
    const answer = tmdbAnswer();
    const owned = withOwnedService(answer, true);
    expect(owned.providers).toEqual([OWNED_SERVICE, "Netflix"]);
    expect(owned.availability.subscription.map((provider) => provider.name)).toEqual([OWNED_SERVICE, "Netflix"]);
    expect(owned.availability.rent).toBe(answer.availability.rent);
    expect(answer.providers).toEqual(["Netflix"]);
  });

  it("hands back the same object for the same answer, so readouts see no change", () => {
    const answer = tmdbAnswer();
    expect(withOwnedService(answer, true)).toBe(withOwnedService(answer, true));
    expect(withOwnedService(withOwnedService(answer, true), true)).toBe(withOwnedService(answer, true));
  });

  it("marks a movie no service carries, and a lookup that failed", () => {
    const owned = withOwnedService({ providers: [], availability: {}, status: "failed" }, true);
    expect(owned.providers).toEqual([OWNED_SERVICE]);
    expect(owned.status).toBe("failed");
  });
});

describe("naming the service", () => {
  it("recognizes it whatever the case", () => {
    expect(isOwnedService("i have it")).toBe(true);
    expect(isOwnedService("Netflix")).toBe(false);
  });

  it("says where a count is in words, not as a service name", () => {
    expect(describeServicePlace("Max")).toBe("on Max");
    expect(describeServicePlace(OWNED_SERVICE)).toBe("you have");
  });

  it("draws its own logo and leaves every other service to TMDB", () => {
    expect(getServiceLogoUrl(OWNED_SERVICE)).toBe(OWNED_SERVICE_LOGO_URL);
    expect(getServiceLogoUrl("Netflix")).toMatch(/^https:\/\/image\.tmdb\.org\/t\/p\/w92\//);
    expect(getServiceLogoUrl("A service nobody has heard of")).toBeNull();
  });

  it("puts a provider list in step with the mark as it is now", () => {
    expect(withOwnedProviderNames(["Netflix"], true)).toEqual(["I have it", "Netflix"]);
    expect(withOwnedProviderNames(["I have it", "Netflix"], false)).toEqual(["Netflix"]);
    expect(withOwnedProviderNames(["I have it", "Netflix"], true)).toEqual(["I have it", "Netflix"]);
    expect(withOwnedProviderNames(undefined, false)).toEqual([]);
  });
});
