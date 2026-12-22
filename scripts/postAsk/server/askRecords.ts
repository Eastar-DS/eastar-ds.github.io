// 요청 기록(한 줄이 JSON 하나, 덧붙이기만 함)을 읽어 요청마다의 지금 상태로 바꾸는 순수 함수입니다.
import type { AskRecord, AskStatus } from "../types.ts";

type AskEntry = Extract<AskRecord, { type: "ask" }>;
type DeliveryEntry = Extract<AskRecord, { type: "delivery" }>;

export interface AskState {
  ask: AskEntry;
  /** 마지막으로 보낸 기록. 다시 보냈으면 다시 보낸 것 */
  delivery: DeliveryEntry | undefined;
  status: AskStatus;
  /** 답이나, 보내지 못했거나 답을 받지 못한 까닭 */
  detail: string;
}

const RECORD_TYPES = new Set(["ask", "delivery", "answer", "missed", "dismiss"]);

const isRecord = (value: unknown): value is AskRecord =>
  typeof value === "object" &&
  value !== null &&
  "type" in value &&
  typeof value.type === "string" &&
  RECORD_TYPES.has(value.type) &&
  "id" in value &&
  typeof value.id === "string";

/** 기록 파일의 글을 줄마다 읽습니다. 읽지 못한 줄은 건너뜁니다 */
export const parseRecords = (text: string) =>
  text.split("\n").flatMap((line) => {
    if (line.trim() === "") return [];

    try {
      const value: unknown = JSON.parse(line);
      return isRecord(value) ? [value] : [];
    } catch {
      return [];
    }
  });

/**
 * 요청마다의 지금 상태를 보낸 순서로 돌려줍니다. 치운 요청은 뺍니다.
 * 다시 보낸 요청은 마지막으로 보낸 뒤의 답만 봅니다. 앞서 답을 받지 못했다는 줄이 다시 보낸 요청을 덮지 않게 합니다
 */
export const toAskStates = (records: AskRecord[]) => {
  const states = new Map<string, AskState>();
  const dismissed = new Set<string>();

  for (const record of records) {
    if (record.type === "ask") {
      states.set(record.id, { ask: record, delivery: undefined, status: "failed", detail: "보낸 기록이 없음" });
      continue;
    }

    const state = states.get(record.id);
    if (!state) continue;

    if (record.type === "dismiss") {
      dismissed.add(record.id);
    } else if (record.type === "delivery") {
      state.delivery = record;
      state.status = record.ok ? "waiting" : "failed";
      state.detail = record.ok ? "" : (record.error ?? "보내지 못함");
    } else if (state.delivery?.ok && state.status === "waiting") {
      state.status = record.type === "answer" ? "answered" : "missed";
      state.detail = record.type === "answer" ? record.text : record.reason;
    }
  }

  return [...states.values()].filter((state) => !dismissed.has(state.ask.id));
};
