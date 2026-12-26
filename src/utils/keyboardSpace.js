// What an on-screen keyboard leaves of the screen. Android shortens the page
// itself (index.html's interactive-widget), but an iPhone only lays the
// keyboard over it, so the sheets that hold a field read the room left here.
export function trackVisibleViewport(win = window) {
  const viewport = win.visualViewport;
  if (!viewport) return () => {};
  const root = win.document.documentElement;
  let height = 0;
  const update = () => {
    // Pinching in shrinks it too, and that is not a keyboard.
    if (viewport.scale > 1.01) return;
    const shrank = viewport.height < height;
    height = viewport.height;
    root.style.setProperty("--visible-height", `${viewport.height}px`);
    root.style.setProperty("--visible-top", `${viewport.offsetTop}px`);
    // Any sheet on screen just got shorter, which can leave a field low in it out of sight.
    const field = win.document.activeElement;
    if (shrank && field?.closest?.('[role="dialog"]')) field.scrollIntoView({ block: "nearest" });
  };
  update();
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  return () => {
    viewport.removeEventListener("resize", update);
    viewport.removeEventListener("scroll", update);
  };
}

// Room for the page header and the section's own title above the field.
const HEADER_ROOM_PX = 124;

// Focus a field that opens partway down a page. On a touch screen, one the
// keyboard would cover moves up first, with what it searches below it, rather
// than being shoved up by the browser once the keyboard is already open.
export function focusAboveKeyboard(field, win = window) {
  if (!field) return;
  const isTouch = win.matchMedia?.("(pointer: coarse)")?.matches;
  const { top, bottom } = field.getBoundingClientRect();
  if (isTouch && bottom > win.innerHeight * 0.45) {
    holdSearchRoom(win);
    win.scrollBy({ top: top - HEADER_ROOM_PX, behavior: "instant" });
  }
  field.focus({ preventScroll: Boolean(isTouch) });
}

// The room outlives the search. Taking it back as the field closes would drop
// the page out from under whoever closed it, so it goes once they have scrolled
// to where it cannot be seen.
function holdSearchRoom(win) {
  const root = win.document.documentElement;
  if (root.dataset.searchRoom !== undefined) return;
  const heightWithout = root.scrollHeight;
  root.dataset.searchRoom = "";
  const room = root.scrollHeight - heightWithout;
  const release = () => {
    // A sheet over the page pins it, which reads as a scroll to the top.
    if (win.document.body.style.position === "fixed" || win.document.querySelector(".list-search")) return;
    if (win.scrollY > 0 && win.scrollY + win.innerHeight > root.scrollHeight - room) return;
    delete root.dataset.searchRoom;
    win.removeEventListener("scroll", release);
  };
  win.addEventListener("scroll", release, { passive: true });
}
