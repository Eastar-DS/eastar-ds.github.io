import { describe, expect, it } from "vitest";

import placeFootnotePopover from "./placeFootnotePopover";

const viewport = { width: 390, height: 800 };
const popover = { width: 300, height: 120 };
const edge = 20;
const gap = 8;

const anchorAt = ({ top, left }: { top: number; left: number }) => ({
  top,
  bottom: top + 16,
  left,
  right: left + 10,
});

describe("placeFootnotePopover", () => {
  it("자리가 있으면 번호 아래에 두고 가로는 번호 가운데에 맞춘다", () => {
    expect(
      placeFootnotePopover({ anchor: anchorAt({ top: 200, left: 190 }), popover, viewport, edge, gap }),
    ).toEqual({ top: 224, left: 45 });
  });

  it("화면 아래쪽 번호는 아래에 자리가 모자라면 번호 위에 둔다", () => {
    expect(
      placeFootnotePopover({ anchor: anchorAt({ top: 700, left: 190 }), popover, viewport, edge, gap }),
    ).toEqual({ top: 572, left: 45 });
  });

  it("위아래 모두 다 들어가지 않으면 자리가 넓은 쪽에 둔다", () => {
    const tallPopover = { width: 300, height: 500 };

    expect(
      placeFootnotePopover({ anchor: anchorAt({ top: 300, left: 190 }), popover: tallPopover, viewport, edge, gap }).top,
    ).toBe(324);
    expect(
      placeFootnotePopover({ anchor: anchorAt({ top: 450, left: 190 }), popover: tallPopover, viewport, edge, gap }).top,
    ).toBe(-58);
  });

  it("오른쪽 끝 번호는 상자가 화면 오른쪽 가장자리 안쪽에 들어오게 당긴다", () => {
    expect(
      placeFootnotePopover({ anchor: anchorAt({ top: 200, left: 360 }), popover, viewport, edge, gap }).left,
    ).toBe(70);
  });

  it("왼쪽 끝 번호는 상자를 화면 왼쪽 가장자리에서 띄운다", () => {
    expect(
      placeFootnotePopover({ anchor: anchorAt({ top: 200, left: 24 }), popover, viewport, edge, gap }).left,
    ).toBe(20);
  });
});
