import { describe, expect, it } from "vitest";

import type { AskRecord } from "../types.ts";
import { parseRecords, toAskStates } from "./askRecords.ts";

const ask = (id: string): AskRecord => ({
  type: "ask",
  id,
  at: "2026-12-22T01:00:00.000Z",
  slug: "sample-post",
  mode: "edit",
  request: "고쳐 주세요",
  selection: "",
  kind: null,
  target: null,
  rowLine: null,
  before: null,
  after: null,
  headingPath: [],
});
const sent = (id: string): AskRecord => ({ type: "delivery", id, at: "2026-12-22T01:00:01.000Z", ok: true, agentId: "agent", baselineMessageId: null });
const unsent = (id: string): AskRecord => ({ type: "delivery", id, at: "2026-12-22T01:00:01.000Z", ok: false, error: "에이전트를 찾지 못했습니다" });

const statusOf = (records: AskRecord[]) => toAskStates(records).map((state) => [state.ask.id, state.status, state.detail]);

describe("parseRecords", () => {
  it("줄마다 읽고, 깨진 줄과 모르는 종류의 줄은 건너뛴다", () => {
    const text = [JSON.stringify(ask("d_aaaaaa1")), "{깨진 줄", JSON.stringify({ type: "other", id: "x" }), "", JSON.stringify(sent("d_aaaaaa1"))].join("\n");

    expect(parseRecords(text).map((record) => record.type)).toEqual(["ask", "delivery"]);
  });
});

describe("toAskStates", () => {
  it("보낸 뒤 답이 붙기 전까지는 기다리는 중이고 답이 붙으면 답이 보인다", () => {
    expect(statusOf([ask("d_aaaaaa1"), sent("d_aaaaaa1")])).toEqual([["d_aaaaaa1", "waiting", ""]]);
    expect(statusOf([ask("d_aaaaaa1"), sent("d_aaaaaa1"), { type: "answer", id: "d_aaaaaa1", at: "", text: "고쳤습니다." }])).toEqual([["d_aaaaaa1", "answered", "고쳤습니다."]]);
  });

  it("보내지 못한 요청은 까닭과 함께 실패로 남는다", () => {
    expect(statusOf([ask("d_aaaaaa1"), unsent("d_aaaaaa1")])).toEqual([["d_aaaaaa1", "failed", "에이전트를 찾지 못했습니다"]]);
    expect(statusOf([ask("d_aaaaaa1")])).toEqual([["d_aaaaaa1", "failed", "보낸 기록이 없음"]]);
  });

  it("다시 보낸 요청은 앞서 받지 못했다는 줄에 덮이지 않고 다시 기다린다", () => {
    const records = [ask("d_aaaaaa1"), sent("d_aaaaaa1"), { type: "missed", id: "d_aaaaaa1", at: "", reason: "답 글이 없음" } satisfies AskRecord];

    expect(statusOf(records)).toEqual([["d_aaaaaa1", "missed", "답 글이 없음"]]);
    expect(statusOf([...records, sent("d_aaaaaa1")])).toEqual([["d_aaaaaa1", "waiting", ""]]);
    expect(statusOf([...records, sent("d_aaaaaa1"), { type: "answer", id: "d_aaaaaa1", at: "", text: "이번에는 답함" }])).toEqual([["d_aaaaaa1", "answered", "이번에는 답함"]]);
  });

  it("먼저 붙은 답은 뒤에 온 줄로 바뀌지 않는다", () => {
    const records: AskRecord[] = [ask("d_aaaaaa1"), sent("d_aaaaaa1"), { type: "answer", id: "d_aaaaaa1", at: "", text: "첫 답" }, { type: "answer", id: "d_aaaaaa1", at: "", text: "둘째 답" }];

    expect(statusOf(records)).toEqual([["d_aaaaaa1", "answered", "첫 답"]]);
  });

  it("치운 요청은 빼고 보낸 순서로 돌려준다", () => {
    const records: AskRecord[] = [ask("d_aaaaaa1"), ask("d_bbbbbb2"), sent("d_bbbbbb2"), sent("d_aaaaaa1"), { type: "dismiss", id: "d_aaaaaa1", at: "" }, ask("d_cccccc3")];

    expect(statusOf(records).map(([id]) => id)).toEqual(["d_bbbbbb2", "d_cccccc3"]);
  });
});
