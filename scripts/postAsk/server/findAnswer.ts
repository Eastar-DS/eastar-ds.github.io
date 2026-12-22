// 에이전트의 차례 기록에서 요청의 답을 찾는 순수 함수입니다.
// `paseo logs --json`에는 에이전트가 받은 글이 늘 나오지는 않습니다(`paseo send`로 보낸 글은 나오고, 에이전트를 만들 때의 첫 글은 나오지 않음).
// 받은 글의 자리로 짝을 맞추면 어긋날 수 있어, 요청 글에서 답의 맨 끝 줄에 요청 번호를 적어 달라고 하고 그 번호가 든 글을 답으로 봅니다.
import { ASK_ID_PATTERN } from "../constants.ts";

/** `paseo logs --json`의 항목 가운데 답을 찾는 데 쓰는 칸 */
export interface TimelineItem {
  type: string;
  text?: string;
  messageId?: string;
}

interface FindAnswerParams {
  id: string;
  items: TimelineItem[];
  /** 에이전트가 지금 일하는 중인지 */
  isAgentBusy: boolean;
  /** 보내기 직전 에이전트의 마지막 글. 기록에 없으면 그 뒤의 글을 가리지 못하므로 번호가 든 글만 답으로 봅니다 */
  baselineMessageId: string | null | undefined;
  /** 보낸 뒤 지난 시간(밀리초) */
  elapsedMs: number;
  /** 에이전트가 쉬는 것을 처음 본 때의 마지막 글과 그 뒤 지난 시간(밀리초). 번호 없는 글을 답으로 볼 때, 차례가 정말 끝났는지 한 번 더 봅니다 */
  settled: { lastMessageId: string | null; ageMs: number } | undefined;
}

export type AnswerResult =
  | { state: "waiting" }
  | { state: "answered"; text: string }
  | { state: "missed"; reason: string };

/** 번호 없는 글을 답으로 보기 전에 에이전트가 쉬는 것을 두 번 보는 간격 */
export const SETTLE_MS = 8_000;

/** 에이전트가 쉬는데 새 글이 없을 때 답을 받지 못한 것으로 보는 시간 */
export const MISSED_AFTER_MS = 180_000;

const ANY_ID = /요청 번호\s*`?(d_[a-z0-9]{6,20})`?/g;

const isMessage = (item: TimelineItem): item is TimelineItem & { text: string } =>
  item.type === "assistant_message" && typeof item.text === "string" && item.text.trim() !== "";

/** 답 글에서 번호만 적힌 줄을 뺍니다 */
export const stripIdLines = (text: string) =>
  text
    .split("\n")
    .filter((line) => !/^[\s(*_`]*요청 번호\s*`?d_[a-z0-9]{6,20}`?[\s)*_`.]*$/.test(line))
    .join("\n")
    .trim();

/**
 * 요청 하나의 답을 찾습니다.
 * - 요청 번호가 든 글이 있으면 그 글이 답입니다. 에이전트가 아직 일하는 중이고 그 글이 마지막 글이면 차례가 끝나기를 기다립니다.
 * - 번호가 든 글이 없으면, 에이전트가 쉬고 있고 보낸 뒤 새 글이 있으며 두 번 살핀 사이에 달라진 것이 없을 때 마지막 새 글을 답으로 봅니다.
 *   다른 요청의 번호가 든 글은 그 요청의 답이라 뺍니다.
 * - 에이전트가 오래 쉬는데 새 글이 없으면 답을 받지 못한 것으로 봅니다.
 */
const findAnswer = ({ id, items, isAgentBusy, baselineMessageId, elapsedMs, settled }: FindAnswerParams) => {
  if (!ASK_ID_PATTERN.test(id)) throw new Error(`요청 번호의 꼴이 아닙니다: ${id}`);

  const messages = items.filter(isMessage);
  const taggedIndex = messages.findLastIndex((message) => message.text.includes(id));

  if (taggedIndex !== -1) {
    const isLast = taggedIndex === messages.length - 1;
    const waiting: AnswerResult = { state: "waiting" };
    if (isAgentBusy && isLast) return waiting;

    const text = stripIdLines(messages[taggedIndex]?.text ?? "");
    const result: AnswerResult = text ? { state: "answered", text } : { state: "missed", reason: "에이전트의 답 글이 비어 있음" };

    return result;
  }

  const waiting: AnswerResult = { state: "waiting" };
  if (isAgentBusy) return waiting;

  const baselineIndex = baselineMessageId ? messages.findIndex((message) => message.messageId === baselineMessageId) : -1;
  const isBaselineKnown = baselineMessageId === null || baselineIndex !== -1;
  const fresh = isBaselineKnown
    ? messages.slice(baselineIndex + 1).filter((message) => [...message.text.matchAll(ANY_ID)].length === 0)
    : [];
  const last = fresh.at(-1);
  const lastMessageId = messages.at(-1)?.messageId ?? null;
  const isSettled = settled !== undefined && settled.lastMessageId === lastMessageId && settled.ageMs >= SETTLE_MS;

  if (last && isSettled) {
    const result: AnswerResult = { state: "answered", text: last.text.trim() };
    return result;
  }

  if (!last && elapsedMs >= MISSED_AFTER_MS) {
    const result: AnswerResult = { state: "missed", reason: "에이전트의 차례가 끝났는데 답 글이 없음" };
    return result;
  }

  return waiting;
};

export default findAnswer;
