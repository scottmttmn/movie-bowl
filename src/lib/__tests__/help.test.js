import { describe, expect, it, vi } from "vitest";
import { askHelp } from "../help";

const client = (token = "t") => ({ auth: { getSession: async () => ({ data: { session: token ? { access_token: token } : null } }) } });
const answering = (body, ok = true) => vi.fn(async () => ({ ok, status: ok ? 200 : 502, json: async () => body }));

describe("askHelp", () => {
  it("asks the search route's help action as the signed-in person and returns the guide's topic", async () => {
    const fetchImpl = answering({ status: "ok", topic: "invite_people" });
    const { ok, topic } = await askHelp("add my partner", { client: client("abc"), fetchImpl });
    expect(ok).toBe(true);
    expect(topic.label).toBe("Invitations");
    expect(fetchImpl).toHaveBeenCalledWith("/api/tmdb/search?type=help&query=add+my+partner", { headers: { Authorization: "Bearer abc" } });
  });

  it("answers with no topic when the model found none, or named one the guide lacks", async () => {
    const none = { ok: true, topic: null };
    expect(await askHelp("q", { client: client(), fetchImpl: answering({ status: "ok", topic: null }) })).toEqual(none);
    expect(await askHelp("q", { client: client(), fetchImpl: answering({ status: "ok", topic: "made_up" }) })).toEqual(none);
  });

  it("says nothing answered when there was no model, no session or a failed request", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const failed = { ok: false, topic: null };
    expect(await askHelp("q", { client: client(), fetchImpl: answering({ status: "unavailable" }) })).toEqual(failed);
    expect(await askHelp("q", { client: client(null), fetchImpl: answering({}) })).toEqual(failed);
    expect(await askHelp("q", { client: client(), fetchImpl: answering({ error: "x" }, false) })).toEqual(failed);
  });
});
