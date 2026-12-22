import type { ASK_KIND_LABELS, ASK_MODE_LABELS } from "./constants.ts";

export type AskKind = keyof typeof ASK_KIND_LABELS;
export type AskMode = keyof typeof ASK_MODE_LABELS;

/** 원본 파일의 줄 범위. 줄 번호는 1부터이고 끝 줄을 포함합니다 */
export interface LineRange {
  start: number;
  end: number;
}

/** 본문 맨 바깥 덩이 하나의 종류와 원본 줄 */
export interface SourceBlock extends LineRange {
  kind: AskKind;
}

/** 페이지가 보내는 누른 곳 */
export interface AskTarget extends LineRange {
  kind: AskKind;
  /** 표의 행을 눌렀으면 그 행의 원본 줄 */
  rowLine?: number;
}

/** 페이지가 보내는 요청 */
export interface AskInput {
  /** 글 페이지의 주소 경로. 서버가 이 값에서 글 이름만 읽어 글 파일을 정합니다 */
  path: string;
  /** 페이지가 그려질 때의 원본 표시값. 그 사이 글이 바뀌었으면 서버가 받지 않습니다 */
  sourceKey: string;
  mode: AskMode;
  request: string;
  selection: string;
  /** 누른 곳 없이 글 전체에 보낸 것이면 null */
  target: AskTarget | null;
}

/** 원본에서 잘라 둔 덩이 하나 */
export interface SourceExcerpt extends LineRange {
  text: string;
}

/** 기록 파일의 한 줄. 덧붙이기만 합니다 */
export type AskRecord =
  | {
      type: "ask";
      id: string;
      at: string;
      slug: string;
      mode: AskMode;
      request: string;
      selection: string;
      kind: AskKind | null;
      target: SourceExcerpt | null;
      rowLine: number | null;
      before: SourceExcerpt | null;
      after: SourceExcerpt | null;
      headingPath: string[];
    }
  | {
      type: "delivery";
      id: string;
      at: string;
      ok: boolean;
      /** 받은 에이전트 */
      agentId?: string;
      /** 보내기 직전 그 에이전트의 마지막 글. 그 뒤에 나온 글만 답으로 봅니다 */
      baselineMessageId?: string | null;
      error?: string;
    }
  | { type: "answer"; id: string; at: string; text: string }
  | { type: "missed"; id: string; at: string; reason: string }
  | { type: "dismiss"; id: string; at: string };

export type AskStatus = "failed" | "waiting" | "answered" | "missed";

/** 지금 원본에서 다시 찾은 요청의 자리 */
export type AskPlace =
  | { by: "whole" }
  /** 누른 덩이가 그대로 있음 */
  | ({ by: "target" } & LineRange)
  /** 누른 덩이는 바뀌었고 앞 덩이가 남아 있음. 그 끝 줄 */
  | { by: "before"; line: number }
  /** 누른 덩이와 앞 덩이는 바뀌었고 뒤 덩이가 남아 있음. 그 첫 줄 */
  | { by: "after"; line: number }
  | { by: "lost" };

/** 화면에 보이는 요청 하나 */
export interface AskView {
  id: string;
  at: string;
  mode: AskMode;
  request: string;
  selection: string;
  kind: AskKind | null;
  /** 누른 곳의 원본 첫 줄. 자리를 잃었을 때 무엇을 눌렀는지 알립니다 */
  excerpt: string;
  status: AskStatus;
  /** 답이나, 보내지 못했거나 답을 받지 못한 까닭 */
  detail: string;
  place: AskPlace;
}

/** 글 한 편의 지금 상태 */
export interface PostAskState {
  /** 지금 원본의 표시값 */
  sourceKey: string;
  /** 본문 맨 바깥 덩이의 목록. 페이지가 그려진 뒤 글이 바뀌어 다시 그리기 전이면 null */
  blocks: SourceBlock[] | null;
  asks: AskView[];
}

/** 서버가 요청을 받지 않았을 때의 응답 */
export interface PostAskError {
  message: string;
  /** 글이 바뀌어 페이지를 다시 그려야 하면 true */
  isStale?: boolean;
}
