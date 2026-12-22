// 읽던 자리를 지킵니다. 답 카드가 끼거나 글이 고쳐져 페이지가 다시 그려져도, 화면 맨 위에 걸쳐 있던 덩이를 같은 높이에 다시 놓습니다.
import { toTextKey } from "./dom.ts";
import { listTopElements } from "./pickTarget.ts";
import type { TopRanges } from "./pickTarget.ts";

/** 화면 맨 위에 걸친 덩이와 그 높이 */
export interface Place {
  text: string;
  line: number | null;
  top: number;
}

interface PlaceParams {
  container: Element;
  ranges: TopRanges;
}

/** 지금 화면 맨 위에 걸친 본문 덩이. 본문이 화면 아래에 있거나 이미 지나갔으면 `undefined`이고, 그때는 브라우저에 맡깁니다 */
export const capturePlace = ({ container, ranges }: PlaceParams) => {
  const node = listTopElements(container).find((child) => child.getBoundingClientRect().bottom > 0);
  if (!node) return undefined;

  const { top } = node.getBoundingClientRect();
  if (top > window.innerHeight) return undefined;

  const place: Place = { text: toTextKey(node), line: ranges.get(node)?.start ?? null, top };

  return place;
};

/** 그 덩이를 같은 높이에 다시 놓습니다. 글자가 같은 덩이를 먼저 찾고, 고쳐져 없으면 원본 줄이 가장 가까운 덩이로 갑니다 */
export const restorePlace = ({ container, ranges, place }: PlaceParams & { place: Place }) => {
  const tops = listTopElements(container);
  const distance = (node: Element) => (place.line === null ? 0 : Math.abs((ranges.get(node)?.start ?? Infinity) - place.line));
  const sameText = place.text ? tops.filter((node) => toTextKey(node) === place.text) : [];
  const candidates = sameText.length > 0 ? sameText : place.line === null ? [] : tops.filter((node) => ranges.has(node));
  const node = candidates.reduce<Element | undefined>((best, next) => (best && distance(best) <= distance(next) ? best : next), undefined);
  if (!node) return false;

  const delta = node.getBoundingClientRect().top - place.top;
  if (Math.abs(delta) >= 1) window.scrollBy({ top: delta, behavior: "instant" });

  return true;
};
