import { describe, expect, it } from "vitest";
import { layoutLabels } from "../labelLayout";

const BOUNDS = { min: 8, max: 385, gap: 6 };
const edges = (items, spots) => items.map((item, index) => [spots[index].x - item.width / 2, spots[index].x + item.width / 2]);

describe("layoutLabels", () => {
  it("centres a label on its control when nothing is in the way", () => {
    expect(layoutLabels([{ center: 100, width: 60 }, { center: 300, width: 60 }], BOUNDS))
      .toEqual([{ x: 100, line: 0 }, { x: 300, line: 0 }]);
    expect(layoutLabels([], BOUNDS)).toEqual([]);
  });

  it("fans out labels whose controls sit close, evenly and in order", () => {
    const items = [{ center: 170, width: 70 }, { center: 200, width: 70 }, { center: 230, width: 70 }];
    expect(layoutLabels(items, BOUNDS).map((spot) => spot.x)).toEqual([124, 200, 276]);
  });

  it("keeps a label at the edge on the screen and moves its neighbour over", () => {
    const items = [{ center: 300, width: 64 }, { center: 365, width: 74 }];
    const [first, second] = edges(items, layoutLabels(items, BOUNDS));
    expect(second[1]).toBeLessThanOrEqual(385);
    expect(second[0] - first[1]).toBeGreaterThanOrEqual(6);
  });

  it("uses a second line when a narrow screen cannot hold them in one", () => {
    const items = [140, 170, 200, 230].map((center) => ({ center, width: 90 }));
    const spots = layoutLabels(items, { min: 8, max: 312, gap: 6 });
    expect(spots.map((spot) => spot.line)).toEqual([0, 1, 0, 1]);
    const boxes = edges(items, spots);
    expect(boxes[2][0]).toBeGreaterThan(boxes[0][1]);
    expect(boxes[3][0]).toBeGreaterThan(boxes[1][1]);
    expect(Math.min(...boxes.flat())).toBeGreaterThanOrEqual(8);
    expect(Math.max(...boxes.flat())).toBeLessThanOrEqual(312);
  });
});
