import { describe, expect, it } from "vitest";

import findCardAnchor from "./findCardAnchor.ts";

// 문단(9), 목록(11~14), 코드 칸(16~20), 문단(22)
const RANGES = [
  { start: 9, end: 9 },
  { start: 11, end: 14 },
  { start: 16, end: 20 },
  { start: 22, end: 22 },
];

describe("findCardAnchor", () => {
  it("글 전체에 보낸 요청과 자리를 잃은 요청은 본문 맨 위로 간다", () => {
    expect(findCardAnchor({ place: { by: "whole" }, ranges: RANGES })).toBe("top");
    expect(findCardAnchor({ place: { by: "lost" }, ranges: RANGES })).toBe("lost");
  });

  it("누른 덩이가 그대로면 그 줄이 든 요소다. 목록 항목은 그 목록이다", () => {
    expect(findCardAnchor({ place: { by: "target", start: 16, end: 20 }, ranges: RANGES })).toBe(2);
    expect(findCardAnchor({ place: { by: "target", start: 12, end: 13 }, ranges: RANGES })).toBe(1);
  });

  it("그 줄이 든 요소가 없으면 바로 위의 요소다", () => {
    expect(findCardAnchor({ place: { by: "target", start: 15, end: 15 }, ranges: RANGES })).toBe(1);
    expect(findCardAnchor({ place: { by: "target", start: 3, end: 3 }, ranges: RANGES })).toBe("top");
  });

  it("앞 덩이만 남았으면 그 바로 뒤의 요소다", () => {
    expect(findCardAnchor({ place: { by: "before", line: 9 }, ranges: RANGES })).toBe(1);
    expect(findCardAnchor({ place: { by: "before", line: 12 }, ranges: RANGES })).toBe(1);
    expect(findCardAnchor({ place: { by: "before", line: 22 }, ranges: RANGES })).toBe(3);
  });

  it("뒤 덩이만 남았으면 그 바로 앞의 요소다", () => {
    expect(findCardAnchor({ place: { by: "after", line: 16 }, ranges: RANGES })).toBe(1);
    expect(findCardAnchor({ place: { by: "after", line: 9 }, ranges: RANGES })).toBe("top");
  });

  it("본문에 요소가 없으면 맨 위다", () => {
    expect(findCardAnchor({ place: { by: "before", line: 9 }, ranges: [] })).toBe("top");
  });
});
