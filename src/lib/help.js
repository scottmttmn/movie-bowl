import { requestSearchAction } from "./describedSearch";
import { getHelpTopic } from "../utils/helpTopics";

// The ? panel's one request. `topic` is the guide's, or null when the model
// found none that fits. `ok` is false when nothing answered at all -- no
// model, no session, no network -- because that says nothing about the
// question, and the panel must not claim the guide has no answer.
export async function askHelp(question, options) {
  try {
    const body = await requestSearchAction({ type: "help", query: question }, options);
    return body?.status === "ok" ? { ok: true, topic: getHelpTopic(body.topic) } : { ok: false, topic: null };
  } catch (error) {
    console.warn("[help] Failed to ask", error);
    return { ok: false, topic: null };
  }
}
