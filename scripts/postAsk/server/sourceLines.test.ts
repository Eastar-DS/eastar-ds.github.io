import { describe, expect, it } from "vitest";

import { findFrontmatterEnd, findHeadingPath, findNeighbors, isRangeInside, locateAsk, sliceLines, toLines, toSourceKey } from "./sourceLines.ts";

const SOURCE = [
  "---", // 1
  'title: "시험 글"', // 2
  "---", // 3
  "", // 4
  "첫 문단입니다.", // 5
  "", // 6
  "## 재는 법", // 7
  "", // 8
  "둘째 문단의 첫 줄", // 9
  "둘째 문단의 둘째 줄", // 10
  "", // 11
  "```js title=\"a.js\"", // 12
  "# 제목이 아닌 줄", // 13
  "```", // 14
  "", // 15
  "### 잰 값", // 16
  "", // 17
  "마지막 문단입니다.", // 18
].join("\n");
const LINES = toLines(SOURCE);

describe("toSourceKey", () => {
  it("Astro가 처리기에 넘기는, 앞머리를 빈칸으로 바꾼 원본과 같은 값이 나온다", () => {
    const blanked = ["   ", "               ", "   ", ...LINES.slice(3)].join("\n");

    expect(toSourceKey(blanked)).toBe(toSourceKey(SOURCE));
  });

  it("앞머리의 글자만 바뀌면 같은 값이고 본문이 바뀌면 다른 값이다", () => {
    expect(toSourceKey(SOURCE.replace("시험 글", "다른 제목"))).toBe(toSourceKey(SOURCE));
    expect(toSourceKey(SOURCE.replace("첫 문단", "고친 문단"))).not.toBe(toSourceKey(SOURCE));
  });

  it("줄 끝 공백과 끝의 빈 줄, 줄바꿈 종류는 값에 들지 않는다", () => {
    expect(toSourceKey(`${SOURCE.replaceAll("\n", "  \r\n")}\n\n`)).toBe(toSourceKey(SOURCE));
  });
});

describe("findFrontmatterEnd", () => {
  it("앞머리의 닫는 줄 번호를 돌려주고 앞머리가 없으면 0이다", () => {
    expect(findFrontmatterEnd(LINES)).toBe(3);
    expect(findFrontmatterEnd(["본문"])).toBe(0);
    expect(findFrontmatterEnd(["---", "닫는 줄이 없음"])).toBe(0);
  });
});

describe("isRangeInside, sliceLines", () => {
  it("원본 밖이거나 뒤집힌 줄 범위는 받지 않는다", () => {
    expect(isRangeInside({ lines: LINES, start: 9, end: 10 })).toBe(true);
    expect(isRangeInside({ lines: LINES, start: 0, end: 1 })).toBe(false);
    expect(isRangeInside({ lines: LINES, start: 10, end: 9 })).toBe(false);
    expect(isRangeInside({ lines: LINES, start: 18, end: 19 })).toBe(false);
    expect(isRangeInside({ lines: LINES, start: 1.5, end: 2 })).toBe(false);
  });

  it("끝 줄까지 넣어 자른다", () => {
    expect(sliceLines({ lines: LINES, start: 9, end: 10 })).toEqual({ start: 9, end: 10, text: "둘째 문단의 첫 줄\n둘째 문단의 둘째 줄" });
  });
});

describe("findNeighbors", () => {
  it("빈 줄로 나뉜 바로 앞과 뒤의 덩이를 돌려준다", () => {
    expect(findNeighbors({ lines: LINES, start: 9, end: 10 })).toEqual({
      before: { start: 7, end: 7, text: "## 재는 법" },
      after: { start: 12, end: 14, text: '```js title="a.js"\n# 제목이 아닌 줄\n```' },
    });
  });

  it("앞머리는 앞 덩이로 치지 않고, 글 끝에서는 뒤 덩이가 없다", () => {
    expect(findNeighbors({ lines: LINES, start: 5, end: 5 }).before).toBeNull();
    expect(findNeighbors({ lines: LINES, start: 18, end: 18 }).after).toBeNull();
  });
});

describe("findHeadingPath", () => {
  it("그 줄이 든 절의 제목을 바깥부터 돌려주고 코드 칸 안의 # 줄은 뺀다", () => {
    expect(findHeadingPath({ lines: LINES, line: 5 })).toEqual([]);
    expect(findHeadingPath({ lines: LINES, line: 9 })).toEqual(["재는 법"]);
    expect(findHeadingPath({ lines: LINES, line: 18 })).toEqual(["재는 법", "잰 값"]);
  });

  it("제목 줄을 누르면 그 제목까지 든다", () => {
    expect(findHeadingPath({ lines: LINES, line: 16 })).toEqual(["재는 법", "잰 값"]);
  });
});

describe("locateAsk", () => {
  const target = sliceLines({ lines: LINES, start: 9, end: 10 });
  const { before, after } = findNeighbors({ lines: LINES, start: 9, end: 10 });

  it("누른 곳이 없으면 글 전체다", () => {
    expect(locateAsk({ lines: LINES, target: null, before: null, after: null })).toEqual({ by: "whole" });
  });

  it("위쪽에 줄이 늘어도 누른 덩이를 글자로 다시 찾는다", () => {
    const lines = toLines(SOURCE.replace("첫 문단입니다.", "첫 문단입니다.\n\n새로 넣은 문단입니다."));

    expect(locateAsk({ lines, target, before, after })).toEqual({ by: "target", start: 11, end: 12 });
  });

  it("누른 덩이가 고쳐졌으면 앞 덩이의 끝 줄을 돌려준다", () => {
    const lines = toLines(SOURCE.replace("둘째 문단의 첫 줄", "고친 줄"));

    expect(locateAsk({ lines, target, before, after })).toEqual({ by: "before", line: 7 });
  });

  it("앞 덩이도 고쳐졌으면 뒤 덩이의 첫 줄을 돌려준다", () => {
    const lines = toLines(SOURCE.replace("둘째 문단의 첫 줄", "고친 줄").replace("## 재는 법", "## 재는 방법"));

    expect(locateAsk({ lines, target, before, after })).toEqual({ by: "after", line: 12 });
  });

  it("셋 다 없으면 자리를 잃은 것이다", () => {
    const lines = toLines("---\ntitle: x\n---\n\n통째로 다시 쓴 글입니다.");

    expect(locateAsk({ lines, target, before, after })).toEqual({ by: "lost" });
  });

  it("같은 글자가 여러 곳이면 보낸 때의 줄에 가까운 곳이다", () => {
    const lines = ["같은 줄", "", "다른 줄", "", "같은 줄"];

    expect(locateAsk({ lines, target: { start: 5, end: 5, text: "같은 줄" }, before: null, after: null })).toEqual({ by: "target", start: 5, end: 5 });
  });
});
