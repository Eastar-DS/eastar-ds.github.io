// 누른 요소에서 원본 줄을 알아냅니다. 줄 표시(data-post-ask-src)는 처리기 플러그인(server/sourceMarks.ts)이 붙입니다.
import { ASK_KIND_LABELS, SOURCE_ATTRIBUTE } from "../constants.ts";
import type { AskKind, LineRange, SourceBlock } from "../types.ts";
import matchBlocks from "./matchBlocks.ts";

/** 요청을 보낼 곳 */
export interface Picked extends LineRange {
  kind: AskKind;
  /** 표의 행을 눌렀으면 그 행의 원본 줄 */
  rowLine?: number;
  /** 누른 곳으로 표시할 요소 */
  element: Element;
  /** 그 요소가 든 본문 맨 바깥 요소. 요청 칸과 답을 이 뒤에 붙입니다 */
  anchor: Element;
}

/** 본문 맨 바깥 요소마다의 원본 줄 */
export type TopRanges = Map<Element, LineRange & { kind: AskKind | null }>;

const OWN_TAGS = new Set(["post-ask-slot", "script", "style", "link", "template"]);

/**
 * 이미 누르는 것들입니다. 여기서 일어난 누름은 요청 칸을 열지 않고 그 요소에 맡깁니다.
 * 링크와 각주 번호, 코드 복사 버튼, 접는 칸의 제목, 입력 칸, 각주 상자, 글 속 데모(astro-island)가 듭니다
 */
const INTERACTIVE =
  'a[href], button, summary, input, textarea, select, label, audio, video, iframe, [role="button"], [role="slider"], [role="tab"], [role="switch"], [contenteditable=""], [contenteditable="true"], [data-footnote-popover], astro-island, post-ask-slot, post-ask-dock';

const isKind = (value: string): value is AskKind => Object.hasOwn(ASK_KIND_LABELS, value);

/** 요소에 붙은 줄 표시를 읽습니다. 표의 행은 종류가 `tableRow`입니다 */
export const readSource = (node: Element | null | undefined) => {
  const [kind, start, end, top] = (node?.getAttribute(SOURCE_ATTRIBUTE) ?? "").split(":");
  const range = { start: Number(start), end: Number(end) };

  if (!kind || !Number.isInteger(range.start) || !Number.isInteger(range.end)) return undefined;
  if (kind !== "tableRow" && !isKind(kind)) return undefined;

  return { ...range, kind: kind as AskKind | "tableRow", isTop: top === "top" };
};

/** 본문(PostBody가 그린 글)을 감싼 요소. 글 페이지가 아니면 `undefined` */
export const findContainer = () => document.querySelector(`[${SOURCE_ATTRIBUTE}$=":top"]`)?.parentElement ?? undefined;

/** 본문 맨 바깥 요소 가운데 글이 그린 것 */
export const listTopElements = (container: Element) => [...container.children].filter((child) => !OWN_TAGS.has(child.localName));

const coverOf = (node: Element) => {
  const own = readSource(node);
  if (own) return { start: own.start, end: own.end };

  const inner = [...node.querySelectorAll(`[${SOURCE_ATTRIBUTE}]`)].flatMap((child) => readSource(child) ?? []);
  if (inner.length === 0) return null;

  return { start: Math.min(...inner.map((source) => source.start)), end: Math.max(...inner.map((source) => source.end)) };
};

/**
 * 본문 맨 바깥 요소마다 원본 줄을 정합니다. 줄 표시가 요소에 남지 않는 제목, 표, 코드 칸, 부품은 서버가 준 덩이 목록과 차례를 맞춥니다.
 * 각주 구획은 글 끝에 따로 모여 그려지므로 차례 맞추기에서는 빼고, 안에 든 각주 정의의 줄로 범위만 잡습니다
 */
export const collectTopRanges = ({ container, blocks }: { container: Element; blocks: SourceBlock[] }) => {
  const ranges: TopRanges = new Map();
  const tops = listTopElements(container);
  const flow = tops.filter((node) => !node.matches("[data-footnotes]"));
  const matched = matchBlocks({ hints: flow.map(coverOf), blocks });

  flow.forEach((node, index) => {
    const block = matched[index];
    if (block) ranges.set(node, block);
  });

  for (const node of tops) {
    const cover = !ranges.has(node) && coverOf(node);
    if (cover) ranges.set(node, { ...cover, kind: null });
  }

  return ranges;
};

const topOf = ({ node, container }: { node: Element; container: Element }) => {
  let current: Element | null = node;
  while (current && current.parentElement !== container) current = current.parentElement;

  return current ?? undefined;
};

interface PickTargetParams {
  target: EventTarget | null;
  container: Element;
  ranges: TopRanges;
}

/**
 * 누른 곳에서 요청을 보낼 덩이를 고릅니다. 누를 수 없는 곳이면 `undefined`입니다.
 * - 줄 표시가 붙은 가장 가까운 요소를 고릅니다. 목록 항목과 인용 안의 문단은 그 항목과 인용으로, 표의 행은 표 전체로 올립니다.
 * - 줄 표시가 없는 요소(제목, 코드 칸, 부품)는 본문 맨 바깥 요소의 줄을 씁니다.
 */
const pickTarget = ({ target, container, ranges }: PickTargetParams) => {
  if (!(target instanceof Element) || !container.contains(target) || target === container) return undefined;
  if (target.closest(INTERACTIVE)) return undefined;

  const anchor = topOf({ node: target, container });
  if (!anchor) return undefined;

  const marked = target.closest(`[${SOURCE_ATTRIBUTE}]`);
  const source = marked && container.contains(marked) ? readSource(marked) : undefined;

  if (marked && source?.kind === "tableRow") {
    const table = marked.closest("table") ?? marked;
    const rows = [...table.querySelectorAll(`tr[${SOURCE_ATTRIBUTE}]`)].flatMap((row) => readSource(row) ?? []);
    const picked: Picked = {
      kind: "table",
      start: Math.min(...rows.map((row) => row.start)),
      end: Math.max(...rows.map((row) => row.end)),
      rowLine: source.start,
      element: table,
      anchor,
    };

    return picked;
  }

  if (marked && source && source.kind !== "tableRow") {
    const parent = marked.parentElement;
    const parentSource = readSource(parent);
    const isLifted = source.kind === "paragraph" && (parentSource?.kind === "listItem" || parentSource?.kind === "blockquote");
    const chosen = isLifted && parent && parentSource && parentSource.kind !== "tableRow" ? { node: parent, source: parentSource } : { node: marked, source };
    const picked: Picked = { kind: chosen.source.kind as AskKind, start: chosen.source.start, end: chosen.source.end, element: chosen.node, anchor };

    return picked;
  }

  const range = ranges.get(anchor);
  if (!range?.kind) return undefined;

  const picked: Picked = { kind: range.kind, start: range.start, end: range.end, element: anchor, anchor };

  return picked;
};

export default pickTarget;
