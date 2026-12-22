import { describe, expect, it } from "vitest";

import { MAX_SOURCE_TEXT_LENGTH } from "../constants.ts";
import composeMessage from "./composeMessage.ts";

const BASE: Parameters<typeof composeMessage>[0] = {
  id: "d_abc123def",
  file: "/repo/src/content/posts/sample-post/index.mdx",
  mode: "edit",
  request: "두 문장으로 나눠 주세요",
  selection: "",
  kind: "paragraph",
  target: { start: 11, end: 11, text: "누른 문단입니다." },
  rowLine: null,
  before: { start: 9, end: 9, text: "앞 문단입니다." },
  after: { start: 13, end: 13, text: "## 다음 절" },
  headingPath: ["시험 글", "재는 법"],
};

describe("composeMessage", () => {
  it("고쳐 달라는 요청은 원본의 줄과 글자, 앞뒤 덩이, 요청, 번호를 적는 안내를 담는다", () => {
    expect(composeMessage(BASE)).toBe(
      [
        "[블로그 글 고치기 요청] 요청 번호 d_abc123def",
        "글 파일: /repo/src/content/posts/sample-post/index.mdx",
        "종류: 고쳐 달라는 요청(글 파일을 고칩니다)",
        "누른 곳: 문단, 원본 11줄",
        "제목 경로: 시험 글 > 재는 법",
        "",
        "누른 곳의 원본 글자:",
        "```",
        "누른 문단입니다.",
        "```",
        "",
        "바로 앞 덩이의 원본 글자:",
        "```",
        "앞 문단입니다.",
        "```",
        "",
        "바로 뒤 덩이의 원본 글자:",
        "```",
        "## 다음 절",
        "```",
        "",
        "줄 번호는 보낸 때의 것입니다. 그 사이 글이 고쳐져 어긋났으면 원본 글자로 찾습니다.",
        "",
        "요청: 두 문장으로 나눠 주세요",
        "",
        "(블로그 개발 서버의 글 페이지에서 이 부분을 눌러 보낸 요청입니다. 이 차례의 마지막 글이 페이지의 그 자리에 답으로 붙고, 글 파일이 바뀌면 페이지가 다시 그려집니다. 마지막 글에는 무엇을 어떻게 고쳤는지만 짧게 적고, 맨 끝 줄에 `요청 번호 d_abc123def`를 그대로 적습니다. 페이지가 그 줄로 이 요청의 답을 알아봅니다.)",
      ].join("\n"),
    );
  });

  it("질문은 글 파일을 고치지 않는다고 적는다", () => {
    const message = composeMessage({ ...BASE, mode: "question" });

    expect(message.startsWith("[블로그 글 질문] 요청 번호 d_abc123def\n")).toBe(true);
    expect(message).toContain("종류: 질문(글 파일을 고치지 않고 답만 합니다)");
    expect(message).toContain("마지막 글에는 답만 짧게 적고");
  });

  it("누른 곳 없이 보낸 요청은 원본 글자 칸이 없다", () => {
    const message = composeMessage({ ...BASE, kind: null, target: null, before: null, after: null, headingPath: ["시험 글"] });

    expect(message).toContain("누른 곳: 없음(글 전체에 보낸 것)");
    expect(message).not.toContain("원본 글자:");
    expect(message).toContain("글 전체에 보낸 요청입니다");
  });

  it("표의 행을 눌렀으면 그 행의 줄을, 글자를 골랐으면 고른 글을 인용으로 적는다", () => {
    const message = composeMessage({ ...BASE, kind: "table", target: { start: 40, end: 44, text: "| 가 | 나 |" }, rowLine: 43, selection: "첫 줄\n둘째 줄" });

    expect(message).toContain("누른 곳: 표, 원본 40~44줄 가운데 43줄의 행");
    expect(message).toContain("그 가운데 고른 글(화면에 보이는 글자라 md 기호가 빠져 있습니다):\n> 첫 줄\n> 둘째 줄");
  });

  it("원본에 백틱 줄이 있으면 그보다 긴 울타리로 감싼다", () => {
    const message = composeMessage({ ...BASE, kind: "code", target: { start: 20, end: 22, text: "```js\nconst a = 1;\n```" } });

    expect(message).toContain("누른 곳의 원본 글자:\n````\n```js\nconst a = 1;\n```\n````");
  });

  it("긴 원본 글자는 잘라 보낸다", () => {
    const message = composeMessage({ ...BASE, target: { start: 11, end: 11, text: "가".repeat(MAX_SOURCE_TEXT_LENGTH + 50) }, before: null, after: null });

    expect(message).toContain(`${"가".repeat(MAX_SOURCE_TEXT_LENGTH)}\n…(뒤는 잘랐습니다. 글 파일에서 읽습니다)`);
    expect(message).not.toContain("가".repeat(MAX_SOURCE_TEXT_LENGTH + 1));
  });
});
