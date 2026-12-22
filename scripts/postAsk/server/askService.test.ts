import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ASK_ID_PATTERN, MAX_REQUEST_LENGTH, MAX_SELECTION_LENGTH } from "../constants.ts";
import type { AskInput, SourceBlock } from "../types.ts";
import createAskService, { toPostSlug } from "./askService.ts";
import { MISSED_AFTER_MS, type TimelineItem } from "./findAnswer.ts";
import type { AgentGateway } from "./paseoGateway.ts";
import { toSourceKey } from "./sourceLines.ts";

const SOURCE = ["---", 'title: "시험 글"', "---", "", "첫 문단입니다.", "", "## 재는 법", "", "둘째 문단입니다.", ""].join("\n");
const BLOCKS: SourceBlock[] = [
  { kind: "paragraph", start: 5, end: 5 },
  { kind: "heading", start: 7, end: 7 },
  { kind: "paragraph", start: 9, end: 9 },
];
const PAGE = "/posts/sample-post/";

let root = "";
let postFile = "";
let clock = Date.parse("2026-12-22T01:00:00.000Z");
/** 처리기가 마지막으로 본 원본 */
let seenSource = SOURCE;
let agents: { id: string; isBusy: boolean }[] = [];
let timeline: TimelineItem[] = [];
let sent: { agentId: string; askId: string; message: string }[] = [];
let sendError: Error | undefined;

const gateway: AgentGateway = {
  list: () => Promise.resolve(agents),
  timeline: () => Promise.resolve(timeline),
  send: (params) => {
    if (sendError) return Promise.reject(sendError);

    sent.push(params);
    return Promise.resolve();
  },
  describe: () => "라벨이 role=blog-editor인 에이전트",
};

const createService = () =>
  createAskService({
    postsDir: path.join(root, "posts"),
    storeDir: path.join(root, "store"),
    gateway,
    blocksOf: () => ({ sourceKey: toSourceKey(seenSource), blocks: BLOCKS }),
    now: () => clock,
  });

const input = (overrides: Partial<AskInput> = {}): AskInput => ({
  path: PAGE,
  sourceKey: toSourceKey(SOURCE),
  mode: "edit",
  request: "두 문장으로 나눠 주세요",
  selection: "",
  target: { kind: "paragraph", start: 9, end: 9 },
  ...overrides,
});

const asksOf = async (service: ReturnType<typeof createService>) => {
  const state = await service.state(PAGE);
  if (!state.ok) throw new Error(state.error.message);

  return state.value.asks;
};

const sendOk = async (service: ReturnType<typeof createService>, overrides: Partial<AskInput> = {}) => {
  const result = await service.send(input(overrides));
  if (!result.ok) throw new Error(result.error.message);

  return result.value.id;
};

beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), "post-ask-test-")));
  postFile = path.join(root, "posts", "sample-post", "index.mdx");
  await mkdir(path.dirname(postFile), { recursive: true });
  await writeFile(postFile, SOURCE);

  // 글 폴더 밖의 파일과, 그 폴더를 가리키는 글 이름
  await mkdir(path.join(root, "outside"));
  await writeFile(path.join(root, "outside", "index.mdx"), "밖의 파일");
  await symlink(path.join(root, "outside"), path.join(root, "posts", "linked-out"));

  clock = Date.parse("2026-12-22T01:00:00.000Z");
  seenSource = SOURCE;
  agents = [{ id: "agent-1", isBusy: false }];
  timeline = [{ type: "assistant_message", messageId: "m1", text: "앞선 글" }];
  sent = [];
  sendError = undefined;
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("toPostSlug", () => {
  it("글 페이지의 주소에서 글 이름만 읽는다", () => {
    expect(toPostSlug("/posts/sample-post/")).toBe("sample-post");
    expect(toPostSlug("/posts/sample-post")).toBe("sample-post");
  });

  it("글 주소 꼴이 아니거나 폴더를 벗어나려는 주소는 읽지 않는다", () => {
    for (const pagePath of ["/", "/about/", "/posts/", "/posts/a/b/", "/posts/../secret/", "/posts/..%2Fsecret/", "/posts/Sample/", "/posts/a_b/", "/posts/a/?x=1"]) {
      expect(toPostSlug(pagePath)).toBeUndefined();
    }
  });
});

describe("createAskService", () => {
  it("글의 원본 표시값과 처리기가 본 덩이 목록을 돌려준다", async () => {
    const state = await createService().state(PAGE);

    expect(state).toEqual({ ok: true, value: { sourceKey: toSourceKey(SOURCE), blocks: BLOCKS, asks: [] } });
  });

  it("처리기가 본 원본이 지금 글 파일과 다르면 덩이 목록을 주지 않는다", async () => {
    seenSource = SOURCE.replace("첫 문단", "옛 문단");

    const state = await createService().state(PAGE);

    expect(state.ok && state.value.blocks).toBeNull();
  });

  it("글 페이지가 아니거나 글 폴더 밖을 가리키는 글 이름은 받지 않는다", async () => {
    const service = createService();

    for (const pagePath of ["/about/", "/posts/no-such-post/", "/posts/linked-out/", "/posts/../outside/", 42, null]) {
      const state = await service.state(pagePath);
      expect(state.ok ? 200 : state.status).toBe(404);
    }

    const result = await service.send(input({ path: "/posts/linked-out/" }));

    expect(result.ok ? 200 : result.status).toBe(404);
    expect(sent).toEqual([]);
  });

  it("요청을 기록하고, 서버가 정한 글 파일과 원본 글자를 담아 에이전트에게 보낸다", async () => {
    const service = createService();
    const id = await sendOk(service, { selection: "둘째 문단" });

    expect(id).toMatch(ASK_ID_PATTERN);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.agentId).toBe("agent-1");
    expect(sent[0]?.askId).toBe(id);
    expect(sent[0]?.message).toContain(`[블로그 글 고치기 요청] 요청 번호 ${id}\n글 파일: ${postFile}\n`);
    expect(sent[0]?.message).toContain("누른 곳: 문단, 원본 9줄\n제목 경로: 시험 글 > 재는 법");
    expect(sent[0]?.message).toContain("누른 곳의 원본 글자:\n```\n둘째 문단입니다.\n```");
    expect(sent[0]?.message).toContain("바로 앞 덩이의 원본 글자:\n```\n## 재는 법\n```");
    expect(sent[0]?.message).toContain("> 둘째 문단");
    expect(await asksOf(service)).toEqual([
      {
        id,
        at: "2026-12-22T01:00:00.000Z",
        mode: "edit",
        request: "두 문장으로 나눠 주세요",
        selection: "둘째 문단",
        kind: "paragraph",
        excerpt: "둘째 문단입니다.",
        status: "waiting",
        detail: "",
        place: { by: "target", start: 9, end: 9 },
      },
    ]);
  });

  it("누른 곳 없이 글 전체에 보낼 수 있다", async () => {
    const service = createService();

    await sendOk(service, { target: null, mode: "question" });

    expect(sent[0]?.message).toContain("누른 곳: 없음(글 전체에 보낸 것)\n제목 경로: 시험 글");
    expect((await asksOf(service))[0]?.place).toEqual({ by: "whole" });
  });

  it("페이지를 그린 뒤 글 파일이 바뀌었으면 받지 않고 다시 그리라고 알린다", async () => {
    const service = createService();
    const stale = await service.send(input({ sourceKey: "0000000000000000" }));

    expect(stale).toMatchObject({ ok: false, status: 409, error: { isStale: true } });

    // 페이지는 새 원본을 보았지만 처리기가 본 원본이 옛 것이면 줄 번호를 믿을 수 없음
    seenSource = SOURCE.replace("첫 문단", "옛 문단");
    expect(await service.send(input())).toMatchObject({ ok: false, status: 409, error: { isStale: true } });
    expect(await service.send(input({ target: null }))).toMatchObject({ ok: true });
  });

  it("빈 요청, 긴 요청, 모르는 종류, 원본 밖의 줄은 받지 않는다", async () => {
    const service = createService();
    const statusOf = async (overrides: Partial<AskInput> | Record<string, unknown>) => {
      const result = await service.send({ ...input(), ...overrides } as Partial<AskInput>);
      return result.ok ? 200 : result.status;
    };

    expect(await statusOf({ request: "   " })).toBe(400);
    expect(await statusOf({ request: "가".repeat(MAX_REQUEST_LENGTH + 1) })).toBe(400);
    expect(await statusOf({ mode: "delete" })).toBe(400);
    expect(await statusOf({ target: { kind: "paragraph", start: 9, end: 99 } })).toBe(400);
    expect(await statusOf({ target: { kind: "script", start: 9, end: 9 } })).toBe(400);
    expect(await statusOf({ target: { kind: "table", start: 5, end: 9, rowLine: 12 } })).toBe(400);
    expect(await statusOf({ target: "src/content/posts/sample-post/index.mdx" })).toBe(400);
    expect(sent).toEqual([]);
  });

  it("고른 글은 상한까지만 담는다", async () => {
    const service = createService();

    await sendOk(service, { selection: "나".repeat(MAX_SELECTION_LENGTH + 10) });

    expect((await asksOf(service))[0]?.selection).toHaveLength(MAX_SELECTION_LENGTH);
  });

  it("에이전트가 없으면 보내지 못한 요청으로 남고, 다시 보낼 수 있다", async () => {
    const service = createService();
    agents = [];

    const id = await sendOk(service);

    expect(await asksOf(service)).toMatchObject([{ id, status: "failed", detail: "라벨이 role=blog-editor인 에이전트를 찾지 못했습니다" }]);

    agents = [{ id: "agent-1", isBusy: false }];
    expect(await service.retry({ path: PAGE, id })).toEqual({ ok: true, value: { id } });
    expect(sent.map((entry) => entry.askId)).toEqual([id]);
    expect(await asksOf(service)).toMatchObject([{ id, status: "waiting" }]);
    expect(await service.retry({ path: PAGE, id })).toMatchObject({ ok: false, status: 409 });
  });

  it("보내는 명령이 실패하면 그 까닭이 남는다", async () => {
    const service = createService();
    sendError = new Error("데몬에 닿지 못했습니다");

    await sendOk(service);

    expect(await asksOf(service)).toMatchObject([{ status: "failed", detail: "데몬에 닿지 못했습니다" }]);
  });

  it("에이전트의 글에 요청 번호가 있으면 답으로 기록에 붙인다", async () => {
    const service = createService();
    const id = await sendOk(service);

    timeline = [...timeline, { type: "assistant_message", messageId: "m2", text: `둘로 나눴습니다.\n\n요청 번호 ${id}` }];
    clock += 5_000;
    await service.refresh("sample-post");

    expect(await asksOf(service)).toMatchObject([{ id, status: "answered", detail: "둘로 나눴습니다." }]);
    expect(await readFile(path.join(root, "store", "sample-post.jsonl"), "utf8")).toContain('"type":"answer"');
  });

  it("에이전트가 일하는 동안에는 기다리고, 쉬는데 글이 없이 오래 지나면 받지 못한 것으로 남긴다", async () => {
    const service = createService();
    const id = await sendOk(service);

    agents = [{ id: "agent-1", isBusy: true }];
    clock += MISSED_AFTER_MS;
    await service.refresh("sample-post");
    expect(await asksOf(service)).toMatchObject([{ id, status: "waiting" }]);

    agents = [{ id: "agent-1", isBusy: false }];
    await service.refresh("sample-post");
    expect(await asksOf(service)).toMatchObject([{ id, status: "missed", detail: "에이전트의 차례가 끝났는데 답 글이 없음" }]);
    expect(await service.retry({ path: PAGE, id })).toEqual({ ok: true, value: { id } });
  });

  it("글이 고쳐지면 답을 붙일 자리를 원본 글자로 다시 찾는다", async () => {
    const service = createService();

    await sendOk(service);
    await writeFile(postFile, SOURCE.replace("둘째 문단입니다.", "둘째 문단을 고쳤습니다."));

    expect((await asksOf(service))[0]?.place).toEqual({ by: "before", line: 7 });
  });

  it("치운 요청은 화면에 돌려주지 않고 기록에는 남는다", async () => {
    const service = createService();
    const id = await sendOk(service);

    expect(await service.dismiss({ path: PAGE, id })).toEqual({ ok: true, value: { id } });
    expect(await asksOf(service)).toEqual([]);
    expect(await readFile(path.join(root, "store", "sample-post.jsonl"), "utf8")).toContain(`"id":"${id}"`);
    expect(await service.dismiss({ path: PAGE, id: "../../etc/passwd" })).toMatchObject({ ok: false, status: 404 });
  });

  it("잇달아 너무 많이 보내면 받지 않는다", async () => {
    const service = createService();

    for (let count = 0; count < 6; count += 1) await sendOk(service);

    expect(await service.send(input())).toMatchObject({ ok: false, status: 429 });

    clock += 10_001;
    expect(await service.send(input())).toMatchObject({ ok: true });
  });
});
