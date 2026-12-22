import { describe, expect, it } from "vitest";

import getFootnoteHitArea from "./getFootnoteHitArea";

const size = 24;

const boxAt = ({ left, width, top = 100, height = 16 }: { left: number; width: number; top?: number; height?: number }) => ({
  top,
  bottom: top + height,
  left,
  right: left + width,
});

// 번호 글자 상자 안쪽으로 들어온 쪽(0보다 작은 값)은 글자 상자까지 누를 수 있습니다
const widthOf = (anchor: ReturnType<typeof boxAt>, area: ReturnType<typeof getFootnoteHitArea>) =>
  anchor.right - anchor.left + Math.max(0, area.left) + Math.max(0, area.right);

describe("getFootnoteHitArea", () => {
  it("가는 숫자와 넓은 숫자 모두 번호 가운데에서 24 × 24px로 넓힌다", () => {
    expect(getFootnoteHitArea({ anchor: boxAt({ left: 100, width: 6 }), neighbors: [], size })).toEqual({
      top: 4,
      right: 9,
      bottom: 4,
      left: 9,
    });
    expect(getFootnoteHitArea({ anchor: boxAt({ left: 100, width: 16 }), neighbors: [], size })).toEqual({
      top: 4,
      right: 4,
      bottom: 4,
      left: 4,
    });
  });

  it("번호가 이미 24px보다 넓으면 그 쪽으로는 넓히지 않는다", () => {
    expect(getFootnoteHitArea({ anchor: boxAt({ left: 100, width: 30, height: 26 }), neighbors: [], size })).toEqual({
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    });
  });

  it("바로 붙은 다른 각주 번호 쪽으로는 글자 상자 1px 안쪽까지만 두고 반대쪽으로 넓혀 폭을 24px로 채운다", () => {
    const three = boxAt({ left: 100, width: 8 });
    const twelve = boxAt({ left: 108, width: 14 });

    const threeArea = getFootnoteHitArea({ anchor: three, neighbors: [{ box: twelve, isFootnoteRef: true }], size });
    const twelveArea = getFootnoteHitArea({ anchor: twelve, neighbors: [{ box: three, isFootnoteRef: true }], size });

    expect(threeArea).toMatchObject({ right: -1, left: 16 });
    expect(twelveArea).toMatchObject({ right: 10, left: -1 });
    expect(widthOf(three, threeArea)).toBe(24);
    expect(widthOf(twelve, twelveArea)).toBe(24);
  });

  it("조금 떨어진 다른 각주 번호와는 사이의 빈자리를 반씩 나누고 1px 떨어뜨린다", () => {
    const anchor = boxAt({ left: 100, width: 6 });
    const nextRef = boxAt({ left: 110, width: 8 });

    expect(
      getFootnoteHitArea({ anchor, neighbors: [{ box: nextRef, isFootnoteRef: true }], size }),
    ).toMatchObject({ right: 1, left: 17 });
  });

  it("옆 링크 쪽으로는 링크 끝에서 1px 떨어진 곳까지만 넓힌다", () => {
    const anchor = boxAt({ left: 100, width: 6 });
    const link = boxAt({ left: 40, width: 55, top: 103, height: 19 });

    expect(getFootnoteHitArea({ anchor, neighbors: [{ box: link, isFootnoteRef: false }], size })).toMatchObject({
      right: 14,
      left: 4,
    });
  });

  it("양쪽이 모두 막히면 빈자리만큼만 넓힌다", () => {
    const anchor = boxAt({ left: 100, width: 6 });
    const before = boxAt({ left: 80, width: 18 });
    const after = boxAt({ left: 109, width: 20 });

    expect(
      getFootnoteHitArea({
        anchor,
        neighbors: [
          { box: before, isFootnoteRef: false },
          { box: after, isFootnoteRef: false },
        ],
        size,
      }),
    ).toMatchObject({ right: 2, left: 1 });
  });

  it("윗줄 링크와 겹치는 쪽으로는 링크 아래 끝에서 1px 떨어진 곳까지만 넓히고, 가로로 비켜 있는 윗줄 링크는 상관하지 않는다", () => {
    const anchor = boxAt({ left: 100, width: 6, top: 100 });
    const linkAbove = boxAt({ left: 90, width: 40, top: 79, height: 19 });
    const farLinkAbove = boxAt({ left: 10, width: 40, top: 79, height: 19 });

    expect(getFootnoteHitArea({ anchor, neighbors: [{ box: linkAbove, isFootnoteRef: false }], size }).top).toBe(1);
    expect(getFootnoteHitArea({ anchor, neighbors: [{ box: farLinkAbove, isFootnoteRef: false }], size }).top).toBe(4);
  });

  it("아랫줄 링크와 넉넉히 떨어져 있으면 아래로 4px 넓힌다", () => {
    const anchor = boxAt({ left: 100, width: 6, top: 100 });
    const linkBelow = boxAt({ left: 90, width: 40, top: 133, height: 19 });

    expect(getFootnoteHitArea({ anchor, neighbors: [{ box: linkBelow, isFootnoteRef: false }], size }).bottom).toBe(4);
  });
});
