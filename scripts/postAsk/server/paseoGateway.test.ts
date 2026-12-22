import { describe, expect, it } from "vitest";

import { toAgentList } from "./paseoGateway.ts";

const agent = (id: string, status: string, updatedAt: string, archivedAt: string | null = null) => ({ id, status, updatedAt, archivedAt, labels: { role: "blog-editor" } });

describe("toAgentList", () => {
  it("세션이 열린 에이전트를 닫힌 에이전트보다 먼저, 그 안에서는 최근에 움직인 것을 먼저 둔다", () => {
    const list = toAgentList([
      agent("closed-new", "closed", "2026-12-22T05:00:00Z"),
      agent("idle-old", "idle", "2026-12-22T01:00:00Z"),
      agent("running-new", "running", "2026-12-22T03:00:00Z"),
    ]);

    expect(list).toEqual([
      { id: "running-new", isBusy: true },
      { id: "idle-old", isBusy: false },
      { id: "closed-new", isBusy: false },
    ]);
  });

  it("보관한 에이전트와 꼴이 다른 항목은 뺀다", () => {
    expect(toAgentList([agent("archived", "idle", "2026-12-22T05:00:00Z", "2026-12-22T06:00:00Z"), { status: "idle" }, "글자", null])).toEqual([]);
    expect(toAgentList({ agents: [] })).toEqual([]);
  });

  it("닫힌 에이전트뿐이면 그 에이전트가 받는다", () => {
    expect(toAgentList([agent("closed", "closed", "2026-12-22T05:00:00Z")])).toEqual([{ id: "closed", isBusy: false }]);
  });
});
