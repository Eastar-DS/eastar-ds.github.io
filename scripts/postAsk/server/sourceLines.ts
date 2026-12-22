// 글 원본(index.mdx)을 줄로 다루는 순수 함수입니다. 페이지가 보낸 줄 번호로 원본 글자를 자르고, 앞뒤 덩이와 제목 경로를 찾습니다.
import { createHash } from "node:crypto";

import type { AskPlace, LineRange, SourceExcerpt } from "../types.ts";

const isBlank = (line: string | undefined) => line === undefined || line.trim() === "";

export const toLines = (source: string) => source.replace(/^\uFEFF/, "").split(/\r?\n/);

/** 앞머리(frontmatter)의 끝 줄 번호. 앞머리가 없으면 0 */
export const findFrontmatterEnd = (lines: string[]) => {
  if (lines[0]?.trimEnd() !== "---") return 0;

  const closingIndex = lines.findIndex((line, index) => index > 0 && line.trimEnd() === "---");

  return closingIndex === -1 ? 0 : closingIndex + 1;
};

/**
 * 원본의 표시값. 페이지가 그려진 때의 원본과 지금 파일이 같은지 견주는 데 씁니다.
 * Astro는 처리기에 앞머리를 빈칸으로 바꾼 원본을 넘기므로, 파일을 읽은 쪽도 앞머리 줄을 빈 줄로 바꿔 같은 값이 나오게 합니다.
 * 앞머리 안의 글자만 바뀌면 본문 줄 번호가 그대로라 같은 값입니다
 */
export const toSourceKey = (source: string) => {
  const lines = toLines(source);
  const frontmatterEnd = findFrontmatterEnd(lines);
  const normalized = lines.map((line, index) => (index < frontmatterEnd ? "" : line.trimEnd()));

  while (normalized.length > 0 && normalized.at(-1) === "") normalized.pop();

  return createHash("sha256").update(normalized.join("\n")).digest("hex").slice(0, 16);
};

/** 줄 범위가 원본 안에 있는지 */
export const isRangeInside = ({ lines, start, end }: LineRange & { lines: string[] }) =>
  Number.isInteger(start) && Number.isInteger(end) && start >= 1 && end >= start && end <= lines.length;

export const sliceLines = ({ lines, start, end }: LineRange & { lines: string[] }) => {
  const excerpt: SourceExcerpt = { start, end, text: lines.slice(start - 1, end).join("\n") };

  return excerpt;
};

/**
 * 누른 곳 바로 앞과 뒤의 덩이를 찾습니다. 덩이는 빈 줄로 나뉜 줄 묶음이고, 앞머리는 덩이로 치지 않습니다.
 * 에이전트가 자리를 찾는 실마리이자, 누른 덩이가 통째로 바뀐 뒤 화면이 답을 붙일 자리를 찾는 실마리입니다
 */
export const findNeighbors = ({ lines, start, end }: LineRange & { lines: string[] }) => {
  const frontmatterEnd = findFrontmatterEnd(lines);
  let before: SourceExcerpt | null = null;
  let after: SourceExcerpt | null = null;

  let cursor = start - 1;
  while (cursor > frontmatterEnd && isBlank(lines[cursor - 1])) cursor -= 1;

  if (cursor > frontmatterEnd) {
    const blockEnd = cursor;
    while (cursor - 1 > frontmatterEnd && !isBlank(lines[cursor - 2])) cursor -= 1;
    before = sliceLines({ lines, start: cursor, end: blockEnd });
  }

  cursor = end + 1;
  while (cursor <= lines.length && isBlank(lines[cursor - 1])) cursor += 1;

  if (cursor <= lines.length) {
    const blockStart = cursor;
    while (cursor + 1 <= lines.length && !isBlank(lines[cursor])) cursor += 1;
    after = sliceLines({ lines, start: blockStart, end: cursor });
  }

  return { before, after };
};

/** 그 줄이 든 절의 제목들을 바깥 제목부터 돌려줍니다. 코드 칸 안의 `#` 줄은 제목으로 보지 않습니다 */
export const findHeadingPath = ({ lines, line }: { lines: string[]; line: number }) => {
  const stack: { depth: number; text: string }[] = [];
  let fence: string | null = null;

  for (let index = findFrontmatterEnd(lines); index < Math.min(line, lines.length); index += 1) {
    const text = lines[index] ?? "";
    const fenceMark = /^\s{0,3}(`{3,}|~{3,})/.exec(text)?.[1];

    if (fenceMark) {
      if (fence === null) fence = fenceMark;
      else if (fenceMark[0] === fence[0] && fenceMark.length >= fence.length) fence = null;
      continue;
    }

    if (fence !== null) continue;

    const heading = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(text);
    if (!heading) continue;

    const depth = (heading[1] ?? "").length;
    while (stack.length > 0 && (stack.at(-1)?.depth ?? 0) >= depth) stack.pop();
    stack.push({ depth, text: heading[2] ?? "" });
  }

  return stack.map((heading) => heading.text);
};

const findText = ({ lines, text, near }: { lines: string[]; text: string; near: number }) => {
  const needle = toLines(text).map((line) => line.trimEnd());
  if (needle.every(isBlank)) return null;

  const haystack = lines.map((line) => line.trimEnd());
  let best: number | null = null;

  for (let index = 0; index + needle.length <= haystack.length; index += 1) {
    if (!needle.every((line, offset) => haystack[index + offset] === line)) continue;

    // 같은 글자가 여러 곳에 있으면 보낸 때의 줄에 가장 가까운 곳입니다
    if (best === null || Math.abs(index + 1 - near) < Math.abs(best - near)) best = index + 1;
  }

  const range: LineRange | null = best === null ? null : { start: best, end: best + needle.length - 1 };

  return range;
};

interface LocateAskParams {
  lines: string[];
  target: SourceExcerpt | null;
  before: SourceExcerpt | null;
  after: SourceExcerpt | null;
}

/**
 * 보낸 때의 원본 글자로 지금 원본에서 요청의 자리를 다시 찾습니다. 줄 번호는 그 사이 글이 고쳐지면 어긋나므로 글자로 찾습니다.
 * 누른 덩이가 그대로면 그 자리, 고쳐져 없으면 앞 덩이의 뒤, 그것도 없으면 뒤 덩이의 앞이고, 셋 다 없으면 자리를 잃은 것으로 봅니다
 */
export const locateAsk = ({ lines, target, before, after }: LocateAskParams) => {
  const whole: AskPlace = { by: "whole" };
  if (!target) return whole;

  const found = findText({ lines, text: target.text, near: target.start });
  if (found) {
    const place: AskPlace = { by: "target", ...found };
    return place;
  }

  const foundBefore = before && findText({ lines, text: before.text, near: before.start });
  if (foundBefore) {
    const place: AskPlace = { by: "before", line: foundBefore.end };
    return place;
  }

  const foundAfter = after && findText({ lines, text: after.text, near: after.start });
  if (foundAfter) {
    const place: AskPlace = { by: "after", line: foundAfter.start };
    return place;
  }

  const lost: AskPlace = { by: "lost" };
  return lost;
};
