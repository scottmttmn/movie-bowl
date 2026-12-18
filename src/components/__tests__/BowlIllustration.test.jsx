import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import BowlIllustration from "../BowlIllustration";
import { BowlKindProvider } from "../../context/BowlKindContext";

describe("BowlIllustration", () => {
  afterEach(() => {
    cleanup();
  });

  const stageFor = (props) => render(<BowlIllustration {...props} />).container.firstChild;

  it("sits still by default", () => {
    const stage = stageFor();
    expect(stage).not.toHaveClass("is-holding");
    expect(stage).not.toHaveClass("is-nudged");
  });

  it("shakes while the draw button is held", () => {
    expect(stageFor({ holdState: "holding" })).toHaveClass("is-holding");
  });

  it("wobbles once for a tap", () => {
    const stage = stageFor({ holdState: "tap" });
    expect(stage).toHaveClass("is-nudged");
    expect(stage).not.toHaveClass("is-holding");
  });

  it("drops a just-added title in as a slip, and replays for the next one", () => {
    expect(stageFor().querySelector(".bowl-add-drop-slip")).toBeNull();
    cleanup();
    const view = render(<BowlIllustration slipDrop={{ key: "m1", title: "Arrival" }} />);
    const first = view.container.querySelector(".bowl-add-drop-slip");
    expect(first).toHaveTextContent("Arrival");
    expect(view.container.querySelector("img")).toHaveClass("is-receiving");

    view.rerender(<BowlIllustration slipDrop={{ key: "m2", title: "Heat" }} />);
    const second = view.container.querySelector(".bowl-add-drop-slip");
    expect(second).toHaveTextContent("Heat");
    // A fresh element is what restarts the CSS fall.
    expect(second).not.toBe(first);
  });

  it("is the violet bowl on an anything bowl's page and the red bowl everywhere else", () => {
    expect(stageFor().querySelector("img").getAttribute("src")).toMatch(/movie-bowl/);
    cleanup();
    const { container } = render(
      <BowlKindProvider value="anything"><BowlIllustration /></BowlKindProvider>
    );
    expect(container.querySelector("img").getAttribute("src")).toMatch(/anything-bowl/);
  });
});
