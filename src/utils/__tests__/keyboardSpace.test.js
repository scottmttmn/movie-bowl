import { afterEach, describe, expect, it, vi } from "vitest";
import { focusAboveKeyboard, trackVisibleViewport } from "../keyboardSpace";

function fakeWindow({ touch = true, height = 800 } = {}) {
  const viewport = Object.assign(new EventTarget(), { height, offsetTop: 0, scale: 1 });
  return {
    document,
    innerHeight: height,
    visualViewport: viewport,
    matchMedia: () => ({ matches: touch }),
    scrollY: 0,
    scrollBy: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

function fieldAt(top) {
  const field = document.createElement("input");
  field.getBoundingClientRect = () => ({ top, bottom: top + 40 });
  field.focus = vi.fn();
  return field;
}

const visibleHeight = () => document.documentElement.style.getPropertyValue("--visible-height");

afterEach(() => {
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
  delete document.documentElement.dataset.searchRoom;
});

describe("trackVisibleViewport", () => {
  it("follows the room the keyboard leaves", () => {
    const win = fakeWindow();
    const stop = trackVisibleViewport(win);
    expect(visibleHeight()).toBe("800px");

    win.visualViewport.height = 460;
    win.visualViewport.offsetTop = 30;
    win.visualViewport.dispatchEvent(new Event("resize"));
    expect(visibleHeight()).toBe("460px");
    expect(document.documentElement.style.getPropertyValue("--visible-top")).toBe("30px");

    stop();
    win.visualViewport.height = 800;
    win.visualViewport.dispatchEvent(new Event("resize"));
    expect(visibleHeight()).toBe("460px");
  });

  it("does not take a pinch for a keyboard", () => {
    const win = fakeWindow();
    trackVisibleViewport(win);
    Object.assign(win.visualViewport, { height: 400, scale: 2 });
    win.visualViewport.dispatchEvent(new Event("resize"));
    expect(visibleHeight()).toBe("800px");
  });

  it("brings a sheet's focused field back into sight, and leaves a page's alone", () => {
    document.body.innerHTML = '<input id="page"><div role="dialog"><input id="sheet"></div>';
    const win = fakeWindow();
    trackVisibleViewport(win);
    const shrinkWith = (id, height) => {
      const field = document.getElementById(id);
      field.scrollIntoView = vi.fn();
      field.focus();
      win.visualViewport.height = height;
      win.visualViewport.dispatchEvent(new Event("resize"));
      return field.scrollIntoView;
    };
    expect(shrinkWith("page", 500)).not.toHaveBeenCalled();
    expect(shrinkWith("sheet", 450)).toHaveBeenCalledWith({ block: "nearest" });
  });

  it("does nothing where the browser has no visual viewport", () => {
    expect(() => trackVisibleViewport({ document })()).not.toThrow();
  });
});

describe("focusAboveKeyboard", () => {
  it("moves a field the keyboard would cover up beside the header first", () => {
    const win = fakeWindow();
    const field = fieldAt(600);
    focusAboveKeyboard(field, win);
    expect(win.scrollBy).toHaveBeenCalledWith({ top: 476, behavior: "instant" });
    expect(field.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("leaves a field that is already clear of it", () => {
    const win = fakeWindow();
    focusAboveKeyboard(fieldAt(160), win);
    expect(win.scrollBy).not.toHaveBeenCalled();
  });

  it("only focuses where there is no touch keyboard", () => {
    const win = fakeWindow({ touch: false });
    const field = fieldAt(600);
    focusAboveKeyboard(field, win);
    expect(win.scrollBy).not.toHaveBeenCalled();
    expect(field.focus).toHaveBeenCalledWith({ preventScroll: false });
  });

  it("keeps the room it scrolled into until that is out of sight", () => {
    const win = fakeWindow();
    const root = document.documentElement;
    const height = vi.spyOn(root, "scrollHeight", "get")
      .mockImplementation(() => (root.dataset.searchRoom === undefined ? 1000 : 1350));
    focusAboveKeyboard(fieldAt(600), win);
    const [, onScroll] = win.addEventListener.mock.calls[0];
    const hasRoom = () => root.dataset.searchRoom !== undefined;

    document.body.innerHTML = '<div class="list-search"></div>';
    win.scrollY = 0;
    onScroll();
    expect(hasRoom()).toBe(true); // still searching

    document.body.innerHTML = "";
    win.scrollY = 476;
    onScroll();
    expect(hasRoom()).toBe(true); // closed, but standing in it

    win.scrollY = 150;
    onScroll();
    expect(hasRoom()).toBe(false);
    expect(win.removeEventListener).toHaveBeenCalledWith("scroll", onScroll);
    height.mockRestore();
  });
});
