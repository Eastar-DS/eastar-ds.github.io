interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface Neighbor {
  /** 각주 번호 옆에 있는 링크 · 단추의 자리. 여러 줄에 걸친 링크는 줄마다 하나씩 넘깁니다 */
  box: Box;
  /** 다른 각주 번호이면 사이의 빈자리를 둘이 반씩 나눠 씁니다 */
  isFootnoteRef: boolean;
}

interface GetFootnoteHitAreaParams {
  /** 각주 번호 링크의 자리(`getBoundingClientRect`) */
  anchor: Box;
  /** 각주 번호 가까이에 있는, 누를 수 있는 다른 것들의 자리 */
  neighbors: Neighbor[];
  /** 누르는 범위의 한 변 길이(px) */
  size: number;
}

// 브라우저가 번호 위에 겹친 빈 상자를 화소에 맞춰 그리며 가장자리가 1px 안쪽까지 밀려나므로(390px 폭 Chrome에서 0.8px을 잼),
// 막는 쪽으로는 이만큼 덜 넓힙니다. 붙은 번호 쪽은 0보다 작아져 번호 글자 상자 안쪽에서 멈춥니다
const EDGE_MARGIN_PX = 1;

/**
 * 각주 번호를 누르거나 마우스를 올리는 범위를 번호 글자 상자에서 위 · 오른쪽 · 아래 · 왼쪽으로 얼마나 넓힐지 정합니다(docs/design-system.md 7.28).
 * 숫자마다 글자 폭이 달라도 범위가 `size` × `size`가 되게 번호 가운데에 맞춰 넓힙니다.
 * 옆 링크나 붙은 다른 번호를 덮지 않게 그쪽으로는 빈자리보다 1px 덜 넓히고, 모자란 폭은 반대쪽으로 넓혀 채웁니다.
 * 0보다 작은 값은 번호 글자 상자 안쪽으로 들어온 거리이고, 그 쪽도 번호 글자 상자까지는 누를 수 있습니다.
 */
const getFootnoteHitArea = ({ anchor, neighbors, size }: GetFootnoteHitAreaParams) => {
  const extraWidth = Math.max(0, size - (anchor.right - anchor.left));
  const extraHeight = Math.max(0, size - (anchor.bottom - anchor.top));
  const anchorCenterX = (anchor.left + anchor.right) / 2;
  const anchorCenterY = (anchor.top + anchor.bottom) / 2;
  const roomOf = ({ gap, isFootnoteRef }: { gap: number; isFootnoteRef: boolean }) =>
    Math.max(0, isFootnoteRef ? gap / 2 : gap) - EDGE_MARGIN_PX;

  // 가로: 번호와 같은 줄에 걸친 것만 막습니다
  let roomLeft = Infinity;
  let roomRight = Infinity;
  neighbors.forEach(({ box, isFootnoteRef }) => {
    if (box.bottom <= anchor.top || box.top >= anchor.bottom) return;

    if ((box.left + box.right) / 2 < anchorCenterX) {
      roomLeft = Math.min(roomLeft, roomOf({ gap: anchor.left - box.right, isFootnoteRef }));
    } else {
      roomRight = Math.min(roomRight, roomOf({ gap: box.left - anchor.right, isFootnoteRef }));
    }
  });

  let left = Math.min(extraWidth / 2, roomLeft);
  let right = Math.min(extraWidth / 2, roomRight);
  // 번호 글자 상자 안쪽으로 들어온 쪽은 글자 상자까지 누를 수 있으므로 0으로 쳐서 남은 폭을 셉니다
  const leftoverOf = () => extraWidth - Math.max(0, left) - Math.max(0, right);
  left += Math.max(0, Math.min(leftoverOf(), roomLeft - left));
  right += Math.max(0, Math.min(leftoverOf(), roomRight - right));

  // 세로: 정한 가로 범위에 걸친 윗줄 · 아랫줄의 것만 막습니다
  let roomTop = Infinity;
  let roomBottom = Infinity;
  neighbors.forEach(({ box, isFootnoteRef }) => {
    if (box.right <= anchor.left - left || box.left >= anchor.right + right) return;
    if (box.bottom > anchor.top && box.top < anchor.bottom) return;

    if ((box.top + box.bottom) / 2 < anchorCenterY) {
      roomTop = Math.min(roomTop, roomOf({ gap: anchor.top - box.bottom, isFootnoteRef }));
    } else {
      roomBottom = Math.min(roomBottom, roomOf({ gap: box.top - anchor.bottom, isFootnoteRef }));
    }
  });

  return {
    top: Math.min(extraHeight / 2, roomTop),
    right,
    bottom: Math.min(extraHeight / 2, roomBottom),
    left,
  };
};

export default getFootnoteHitArea;
