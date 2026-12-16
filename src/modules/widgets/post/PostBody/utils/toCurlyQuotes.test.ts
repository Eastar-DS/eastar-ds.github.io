import { describe, expect, it } from "vitest";

import toCurlyQuotes from "./toCurlyQuotes";

describe("toCurlyQuotes", () => {
  it("곧은 큰따옴표 짝을 여는 따옴표와 닫는 따옴표로 바꾼다", () => {
    expect(toCurlyQuotes('그림 5. 폴더 이름 "프론트엔드 4" 아래 "카드"가 있습니다.')).toBe(
      "그림 5. 폴더 이름 “프론트엔드 4” 아래 “카드”가 있습니다.",
    );
  });

  it("짝이 없는 따옴표와 따옴표가 없는 설명은 그대로 둔다", () => {
    expect(toCurlyQuotes('그림 1. 높이 5" 화면')).toBe('그림 1. 높이 5" 화면');
    expect(toCurlyQuotes("그림 2. 주제별 탭입니다.")).toBe("그림 2. 주제별 탭입니다.");
  });
});
