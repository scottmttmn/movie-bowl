/**
 * What stands in for a screen that is not there yet: its code is downloading,
 * or the session is still being read.
 *
 * It takes no room in the page and stays blank for the first moment. A box
 * drawn in the page's flow showed up in up to three places on one launch --
 * before the header, under it, and again as the screen's own -- which read as
 * the page jumping about. Most waits end before this appears at all.
 */
export default function ScreenLoading({ label = "Loading…" }) {
  return (
    <p className="screen-loading" role="status">
      {label}
    </p>
  );
}
