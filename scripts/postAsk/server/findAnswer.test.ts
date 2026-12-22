import { describe, expect, it } from "vitest";

import findAnswer, { MISSED_AFTER_MS, SETTLE_MS, stripIdLines, type TimelineItem } from "./findAnswer.ts";

const ID = "d_abc123def";
const OTHER_ID = "d_zzz999yyy";

const message = (messageId: string, text: string): TimelineItem => ({ type: "assistant_message", messageId, text });
const tool: TimelineItem = { type: "tool_call" };

const BASE = { id: ID, isAgentBusy: false, baselineMessageId: "m1", elapsedMs: 10_000, settled: undefined };

describe("findAnswer", () => {
  it("요청 번호가 든 글이 답이고 번호 줄은 뺀다", () => {
    const items = [message("m1", "앞선 글"), tool, message("m2", `첫 문장을 둘로 나눴습니다.\n\n요청 번호 ${ID}`)];

    expect(findAnswer({ ...BASE, items })).toEqual({ state: "answered", text: "첫 문장을 둘로 나눴습니다." });
  });

  it("에이전트가 일하는 중이고 번호가 든 글이 마지막 글이면 차례가 끝나기를 기다린다", () => {
    const items = [message("m1", "앞선 글"), message("m2", `고쳤습니다.\n요청 번호 ${ID}`)];

    expect(findAnswer({ ...BASE, items, isAgentBusy: true })).toEqual({ state: "waiting" });
  });

  it("에이전트가 다음 요청을 하는 중이어도 번호가 든 글 뒤에 다른 글이 있으면 답이다", () => {
    const items = [message("m2", `고쳤습니다.\n요청 번호 ${ID}`), message("m3", "다음 요청을 봅니다")];

    expect(findAnswer({ ...BASE, items, isAgentBusy: true })).toEqual({ state: "answered", text: "고쳤습니다." });
  });

  it("번호가 없어도 에이전트가 쉬고 새 글이 있으며 두 번 본 사이에 달라진 것이 없으면 마지막 새 글이 답이다", () => {
    const items = [message("m1", "앞선 글"), message("m2", "번호를 빠뜨린 답")];

    expect(findAnswer({ ...BASE, items })).toEqual({ state: "waiting" });
    expect(findAnswer({ ...BASE, items, settled: { lastMessageId: "m2", ageMs: SETTLE_MS - 1 } })).toEqual({ state: "waiting" });
    expect(findAnswer({ ...BASE, items, settled: { lastMessageId: "m2", ageMs: SETTLE_MS } })).toEqual({ state: "answered", text: "번호를 빠뜨린 답" });
  });

  it("처음 본 뒤 글이 더 나왔으면 다시 기다린다", () => {
    const items = [message("m1", "앞선 글"), message("m2", "중간 글"), message("m3", "마지막 글")];

    expect(findAnswer({ ...BASE, items, settled: { lastMessageId: "m2", ageMs: SETTLE_MS } })).toEqual({ state: "waiting" });
  });

  it("다른 요청의 번호가 든 글과 보내기 전의 글은 답으로 보지 않는다", () => {
    const items = [message("m1", "앞선 글"), message("m2", `다른 요청의 답\n요청 번호 ${OTHER_ID}`)];

    expect(findAnswer({ ...BASE, items, settled: { lastMessageId: "m2", ageMs: SETTLE_MS } })).toEqual({ state: "waiting" });
  });

  it("보내기 전의 마지막 글이 기록에 없으면 번호가 든 글만 답으로 본다", () => {
    const items = [message("m7", "어느 요청의 답인지 모르는 글")];

    expect(findAnswer({ ...BASE, items, settled: { lastMessageId: "m7", ageMs: SETTLE_MS } })).toEqual({ state: "waiting" });
    expect(findAnswer({ ...BASE, items, baselineMessageId: null, settled: { lastMessageId: "m7", ageMs: SETTLE_MS } })).toEqual({ state: "answered", text: "어느 요청의 답인지 모르는 글" });
  });

  it("에이전트가 쉬는데 새 글이 없이 오래 지나면 답을 받지 못한 것이다", () => {
    const items = [message("m1", "앞선 글")];

    expect(findAnswer({ ...BASE, items, elapsedMs: MISSED_AFTER_MS - 1 })).toEqual({ state: "waiting" });
    expect(findAnswer({ ...BASE, items, elapsedMs: MISSED_AFTER_MS })).toEqual({ state: "missed", reason: "에이전트의 차례가 끝났는데 답 글이 없음" });
    expect(findAnswer({ ...BASE, items, elapsedMs: MISSED_AFTER_MS, isAgentBusy: true })).toEqual({ state: "waiting" });
  });

  it("요청 번호의 꼴이 아니면 오류다", () => {
    expect(() => findAnswer({ ...BASE, id: "q_abc123", items: [] })).toThrow("요청 번호의 꼴이 아닙니다");
  });
});

describe("stripIdLines", () => {
  it("번호만 적힌 줄을 꾸밈이 붙어 있어도 뺀다", () => {
    expect(stripIdLines(`답입니다.\n\n\`요청 번호 ${ID}\``)).toBe("답입니다.");
    expect(stripIdLines(`답입니다.\n(요청 번호 ${ID})`)).toBe("답입니다.");
    expect(stripIdLines(`요청 번호 ${ID}에 답합니다.\n둘째 줄`)).toBe(`요청 번호 ${ID}에 답합니다.\n둘째 줄`);
  });
});
