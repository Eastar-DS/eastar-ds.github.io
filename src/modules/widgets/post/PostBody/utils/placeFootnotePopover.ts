interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface Size {
  width: number;
  height: number;
}

interface PlaceFootnotePopoverParams {
  /** 누른 각주 번호의 자리. 화면 왼쪽 위에서 잰 값(`getBoundingClientRect`)입니다 */
  anchor: Box;
  /** 각주 상자의 크기 */
  popover: Size;
  /** 보이는 화면의 크기 */
  viewport: Size;
  /** 상자와 화면 가장자리 사이에 남길 거리(px) */
  edge: number;
  /** 각주 번호와 상자 사이 거리(px) */
  gap: number;
}

/**
 * 각주 상자를 놓을 자리를 화면 왼쪽 위에서 잰 값으로 정합니다(docs/design-system.md 7.28).
 * 상자는 번호 아래에 두고, 아래에 들어갈 자리가 없고 위에는 있으면 번호 위에 둡니다. 어느 쪽에도 다 들어가지 않으면 자리가 넓은 쪽입니다.
 * 가로는 번호 가운데에 맞추되 화면 가장자리에서 `edge`만큼 안쪽으로 당겨, 휴대폰 폭에서도 상자가 잘리지 않게 합니다.
 */
const placeFootnotePopover = ({ anchor, popover, viewport, edge, gap }: PlaceFootnotePopoverParams) => {
  const roomBelow = viewport.height - anchor.bottom - gap - edge;
  const roomAbove = anchor.top - gap - edge;
  const isAbove = popover.height > roomBelow && (popover.height <= roomAbove || roomAbove > roomBelow);

  const anchorCenter = (anchor.left + anchor.right) / 2;
  const maxLeft = viewport.width - edge - popover.width;
  const left = Math.max(edge, Math.min(anchorCenter - popover.width / 2, maxLeft));

  return {
    top: isAbove ? anchor.top - gap - popover.height : anchor.bottom + gap,
    left,
  };
};

export default placeFootnotePopover;
