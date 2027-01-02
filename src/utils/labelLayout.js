// Where the labels of one row go, so each sits as near its own control as it
// can without touching its neighbour or the edge of the screen. Labels keep
// their controls' order, which keeps the lines between them from crossing.

// Centres for one line of labels, or null when they cannot all fit on it.
function fitLine(items, { min, max, gap }) {
  const total = items.reduce((sum, item) => sum + item.width, 0) + gap * (items.length - 1);
  if (total > max - min) return null;
  // Measured from the left of a line already packed tight, "not overlapping"
  // is just "not decreasing": labels that would collide share their average.
  let packed = 0;
  const offsets = items.map((item) => {
    const offset = packed;
    packed += item.width + gap;
    return offset;
  });
  const groups = [];
  items.forEach((item, index) => {
    let group = { sum: item.center - item.width / 2 - offsets[index], count: 1 };
    while (groups.length && groups.at(-1).sum / groups.at(-1).count > group.sum / group.count) {
      const previous = groups.pop();
      group = { sum: previous.sum + group.sum, count: previous.count + group.count };
    }
    groups.push(group);
  });
  const starts = groups.flatMap(({ sum, count }) => Array(count).fill(sum / count));
  return items.map((item, index) =>
    Math.min(Math.max(starts[index], min), max - total) + offsets[index] + item.width / 2);
}

/**
 * `items` are `{ center, width }` from left to right. Returns `{ x, line }` for
 * each: its label's centre, and 0 for the line nearest the controls or 1 for
 * the next one out, used only when a narrow screen cannot hold them in one.
 */
export function layoutLabels(items, bounds) {
  if (items.length === 0) return [];
  const single = fitLine(items, bounds);
  if (single) return single.map((x) => ({ x, line: 0 }));
  const lines = [0, 1].map((line) => items.filter((_, index) => index % 2 === line));
  const centers = lines.map((line) => fitLine(line, bounds) || line.map((item) => item.center));
  return items.map((_, index) => ({ x: centers[index % 2][Math.floor(index / 2)], line: index % 2 }));
}
