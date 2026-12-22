// 답 카드를 본문의 어느 덩이 아래에 둘지 정하는 순수 함수입니다.
import type { AskPlace, LineRange } from "../types.ts";

interface FindCardAnchorParams {
  /** 서버가 지금 원본에서 다시 찾은 요청의 자리 */
  place: AskPlace;
  /** 본문 맨 바깥 요소마다의 원본 줄. 원본 차례입니다 */
  ranges: LineRange[];
}

/**
 * 카드를 붙일 요소의 차례를 돌려줍니다. 글 전체에 보낸 요청은 `"top"`, 자리를 찾지 못한 요청은 `"lost"`입니다.
 * - 누른 덩이가 그대로면 그 줄이 든 요소입니다.
 * - 누른 덩이가 고쳐져 앞 덩이만 남았으면 앞 덩이 바로 뒤의 요소, 뒤 덩이만 남았으면 뒤 덩이 바로 앞의 요소입니다. 고친 덩이가 거기에 있습니다.
 */
const findCardAnchor = ({ place, ranges }: FindCardAnchorParams) => {
  if (place.by === "whole") return "top";
  if (place.by === "lost") return "lost";

  if (place.by === "target") {
    const inside = ranges.findIndex((range) => range.start <= place.start && place.start <= range.end);
    const above = ranges.findLastIndex((range) => range.end < place.start);

    return inside !== -1 ? inside : above !== -1 ? above : "top";
  }

  if (place.by === "before") {
    const next = ranges.findIndex((range) => range.end > place.line);
    return next !== -1 ? next : ranges.length > 0 ? ranges.length - 1 : "top";
  }

  const previous = ranges.findLastIndex((range) => range.start < place.line);

  return previous !== -1 ? previous : "top";
};

export default findCardAnchor;
