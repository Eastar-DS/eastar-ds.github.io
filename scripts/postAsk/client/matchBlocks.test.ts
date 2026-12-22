import { describe, expect, it } from "vitest";

import type { SourceBlock } from "../types.ts";
import matchBlocks from "./matchBlocks.ts";

const BLOCKS: SourceBlock[] = [
  { kind: "paragraph", start: 9, end: 9 },
  { kind: "heading", start: 11, end: 11 },
  { kind: "code", start: 13, end: 18 },
  { kind: "list", start: 20, end: 22 },
  { kind: "component", start: 24, end: 30 },
  { kind: "table", start: 32, end: 36 },
  { kind: "paragraph", start: 38, end: 38 },
];

const kinds = (hints: Parameters<typeof matchBlocks>[0]["hints"]) => matchBlocks({ hints, blocks: BLOCKS }).map((block) => block?.kind ?? null);

describe("matchBlocks", () => {
  it("줄 표시가 남은 요소 사이의 요소를 차례대로 덩이와 짝짓는다", () => {
    // 문단, 제목, 코드 칸, 목록, 부품(안의 문단에 표시), 표(행에 표시), 문단
    const hints = [{ start: 9, end: 9 }, null, null, { start: 20, end: 22 }, { start: 26, end: 26 }, { start: 32, end: 36 }, { start: 38, end: 38 }];

    expect(kinds(hints)).toEqual(["paragraph", "heading", "code", "list", "component", "table", "paragraph"]);
  });

  it("처음과 끝의 표시 없는 요소도 수가 맞으면 짝짓는다", () => {
    const blocks: SourceBlock[] = [{ kind: "heading", start: 5, end: 5 }, { kind: "paragraph", start: 7, end: 7 }, { kind: "code", start: 9, end: 12 }];

    expect(matchBlocks({ hints: [null, { start: 7, end: 7 }, null], blocks })).toEqual(blocks);
  });

  it("부품이 요소를 더 그리거나 덜 그려 수가 맞지 않으면 그 사이는 짝짓지 않는다", () => {
    // 제목과 코드 칸 사이에 원본에 없는 요소가 하나 더 있음
    const hints = [{ start: 9, end: 9 }, null, null, null, { start: 20, end: 22 }];

    expect(kinds(hints)).toEqual(["paragraph", null, null, null, "list"]);
  });

  it("어느 덩이에도 들지 않는 표시는 건너뛰고 나머지는 짝짓는다", () => {
    const hints = [{ start: 9, end: 9 }, { start: 100, end: 101 }, { start: 13, end: 18 }];

    expect(kinds(hints)).toEqual(["paragraph", "heading", "code"]);
  });

  it("요소나 덩이가 없으면 빈 결과다", () => {
    expect(matchBlocks({ hints: [], blocks: BLOCKS })).toEqual([]);
    expect(matchBlocks({ hints: [null, null], blocks: [] })).toEqual([null, null]);
  });
});
