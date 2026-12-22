// 화면의 본문 맨 바깥 요소와 원본의 맨 바깥 덩이를 짝짓는 순수 함수입니다.
// 제목, 표, 코드 칸, 글에 끼운 부품은 본문 부품이 그려서 원본 줄 표시가 요소에 남지 않습니다.
// 표시가 남은 요소를 닻으로 삼고, 닻 사이에 있는 요소와 덩이의 수가 같으면 차례대로 짝짓습니다.
import type { LineRange, SourceBlock } from "../types.ts";

interface MatchBlocksParams {
  /** 본문 맨 바깥 요소마다, 그 요소와 그 안의 요소에 붙은 원본 줄을 모두 덮는 범위. 붙은 것이 없으면 null */
  hints: (LineRange | null)[];
  /** 처리기가 본 맨 바깥 덩이. 원본 차례입니다 */
  blocks: SourceBlock[];
}

/**
 * 요소마다 짝이 된 덩이를 돌려줍니다. 짝을 정하지 못한 요소는 null입니다.
 * 부품이 요소를 그리지 않았거나 여러 개 그려서 닻 사이의 수가 맞지 않으면, 틀린 줄을 보내지 않도록 그 사이는 짝짓지 않습니다
 */
const matchBlocks = ({ hints, blocks }: MatchBlocksParams) => {
  const matched: (SourceBlock | null)[] = hints.map(() => null);
  const anchors = [{ child: -1, block: -1 }];

  hints.forEach((hint, child) => {
    if (!hint) return;

    const from = (anchors.at(-1)?.block ?? -1) + 1;
    const block = blocks.findIndex((entry, index) => index >= from && entry.start <= hint.start && hint.end <= entry.end);
    if (block === -1) return;

    matched[child] = blocks[block] ?? null;
    anchors.push({ child, block });
  });

  anchors.push({ child: hints.length, block: blocks.length });

  for (let index = 0; index + 1 < anchors.length; index += 1) {
    const from = anchors[index];
    const to = anchors[index + 1];
    if (!from || !to) continue;

    const count = to.child - from.child - 1;
    if (count === 0 || count !== to.block - from.block - 1) continue;

    for (let offset = 1; offset <= count; offset += 1) matched[from.child + offset] = blocks[from.block + offset] ?? null;
  }

  return matched;
};

export default matchBlocks;
