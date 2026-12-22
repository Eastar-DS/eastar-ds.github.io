// 글 고치는 에이전트에게 보낼 글을 만드는 순수 함수입니다.
// 꼴은 Paseo 읽는 화면이 같은 에이전트에게 보내는 글과 같게 두고, 첫 줄의 번호와 끝의 안내만 이 화면에 맞췄습니다.
import { ASK_KIND_LABELS, MAX_SOURCE_TEXT_LENGTH } from "../constants.ts";
import type { AskKind, AskMode, LineRange, SourceExcerpt } from "../types.ts";

interface ComposeMessageParams {
  id: string;
  /** 글 파일의 절대 경로. 서버가 정한 값입니다 */
  file: string;
  mode: AskMode;
  request: string;
  selection: string;
  kind: AskKind | null;
  target: SourceExcerpt | null;
  rowLine: number | null;
  before: SourceExcerpt | null;
  after: SourceExcerpt | null;
  /** 글 제목부터 누른 곳이 든 절의 제목까지 */
  headingPath: string[];
}

const HEADLINES = {
  edit: { tag: "[블로그 글 고치기 요청]", kind: "고쳐 달라는 요청(글 파일을 고칩니다)", last: "무엇을 어떻게 고쳤는지만" },
  question: { tag: "[블로그 글 질문]", kind: "질문(글 파일을 고치지 않고 답만 합니다)", last: "답만" },
} as const;

export const toLineText = ({ start, end }: LineRange) => (start === end ? `원본 ${start}줄` : `원본 ${start}~${end}줄`);

/** 원본 글자를 코드 칸으로 감쌉니다. 원본에 백틱 줄이 있어도 칸이 먼저 닫히지 않게 그보다 긴 울타리를 씁니다 */
const toFenced = (text: string) => {
  const clipped =
    text.length > MAX_SOURCE_TEXT_LENGTH
      ? `${text.slice(0, MAX_SOURCE_TEXT_LENGTH)}\n…(뒤는 잘랐습니다. 글 파일에서 읽습니다)`
      : text;
  const longestRun = Math.max(0, ...[...clipped.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));

  return `${fence}\n${clipped}\n${fence}`;
};

const toPlaceLine = ({ kind, target, rowLine }: Pick<ComposeMessageParams, "kind" | "target" | "rowLine">) => {
  if (!target || !kind) return "누른 곳: 없음(글 전체에 보낸 것)";

  const row = rowLine === null ? "" : ` 가운데 ${rowLine}줄의 행`;

  return `누른 곳: ${ASK_KIND_LABELS[kind]}, ${toLineText(target)}${row}`;
};

/** 에이전트에게 보낼 글. 화면에 그려진 글이 아니라 원본 파일의 글자와 줄 번호를 담습니다 */
const composeMessage = ({ id, file, mode, request, selection, kind, target, rowLine, before, after, headingPath }: ComposeMessageParams) => {
  const headline = HEADLINES[mode];
  const parts = [
    [
      `${headline.tag} 요청 번호 ${id}`,
      `글 파일: ${file}`,
      `종류: ${headline.kind}`,
      toPlaceLine({ kind, target, rowLine }),
      ...(headingPath.length > 0 ? [`제목 경로: ${headingPath.join(" > ")}`] : []),
    ].join("\n"),
  ];

  if (target) {
    parts.push(`누른 곳의 원본 글자:\n${toFenced(target.text)}`);
    if (before) parts.push(`바로 앞 덩이의 원본 글자:\n${toFenced(before.text)}`);
    if (after) parts.push(`바로 뒤 덩이의 원본 글자:\n${toFenced(after.text)}`);
    parts.push("줄 번호는 보낸 때의 것입니다. 그 사이 글이 고쳐져 어긋났으면 원본 글자로 찾습니다.");
  }

  if (selection) {
    const quoted = selection
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");

    parts.push(`그 가운데 고른 글(화면에 보이는 글자라 md 기호가 빠져 있습니다):\n${quoted}`);
  }

  parts.push(`요청: ${request}`);
  parts.push(
    `(블로그 개발 서버의 글 페이지에서 ${target ? "이 부분을 눌러" : "글 전체에"} 보낸 요청입니다. 이 차례의 마지막 글이 페이지의 그 자리에 답으로 붙고, 글 파일이 바뀌면 페이지가 다시 그려집니다. 마지막 글에는 ${headline.last} 짧게 적고, 맨 끝 줄에 \`요청 번호 ${id}\`를 그대로 적습니다. 페이지가 그 줄로 이 요청의 답을 알아봅니다.)`,
  );

  return parts.join("\n\n");
};

export default composeMessage;
