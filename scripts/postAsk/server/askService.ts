// 글 고치기 요청을 받아 기록하고, 에이전트에게 보내고, 답을 찾아 기록에 붙입니다.
// 기록은 저장소 밖 폴더에 글마다 한 파일로 쌓입니다. 글 파일은 읽기만 합니다.
import { randomBytes } from "node:crypto";
import { appendFile, mkdir, readFile, realpath } from "node:fs/promises";
import path from "node:path";

import parseFrontmatter from "../../checkPost/parseFrontmatter.ts";
import {
  ASK_ID_PATTERN,
  ASK_KIND_LABELS,
  ASK_MODE_LABELS,
  MAX_ASKS_PER_POST,
  MAX_REQUEST_LENGTH,
  MAX_SELECTION_LENGTH,
} from "../constants.ts";
import type { AskInput, AskKind, AskMode, AskRecord, AskTarget, AskView, PostAskError, PostAskState, SourceBlock } from "../types.ts";
import { parseRecords, toAskStates } from "./askRecords.ts";
import type { AskState } from "./askRecords.ts";
import composeMessage from "./composeMessage.ts";
import findAnswer, { MISSED_AFTER_MS } from "./findAnswer.ts";
import type { AgentGateway } from "./paseoGateway.ts";
import { findHeadingPath, findNeighbors, isRangeInside, locateAsk, sliceLines, toLines, toSourceKey } from "./sourceLines.ts";

interface CreateAskServiceParams {
  /** 글 폴더들이 든 폴더(`src/content/posts`) */
  postsDir: string;
  /** 기록을 쌓는 폴더(저장소 밖) */
  storeDir: string;
  gateway: AgentGateway;
  /** 처리기가 글을 그릴 때 본 맨 바깥 덩이 목록 */
  blocksOf: (file: string) => { sourceKey: string; blocks: SourceBlock[] } | undefined;
  now?: () => number;
}

type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: PostAskError };

const SLUG_PATTERN = /^\/posts\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/;

/** 답을 살피는 간격. 페이지가 묻는 것보다 자주 CLI를 부르지 않습니다 */
const REFRESH_INTERVAL_MS = 2_000;

/** 잇달아 보낼 수 있는 요청 수와 그 시간 */
const BURST_LIMIT = 6;
const BURST_WINDOW_MS = 10_000;

/** 글 페이지의 주소 경로에서 글 이름을 읽습니다. 글 주소 꼴이 아니면 `undefined` */
export const toPostSlug = (pagePath: string) => SLUG_PATTERN.exec(pagePath)?.[1];

const fail = (status: number, message: string, isStale = false): Result<never> => ({ ok: false, status, error: { message, isStale } });

const isKind = (value: unknown): value is AskKind => typeof value === "string" && Object.hasOwn(ASK_KIND_LABELS, value);
const isMode = (value: unknown): value is AskMode => typeof value === "string" && Object.hasOwn(ASK_MODE_LABELS, value);

const toTarget = (value: unknown) => {
  if (typeof value !== "object" || value === null) return undefined;

  const { kind, start, end, rowLine } = value as Record<string, unknown>;
  if (!isKind(kind) || typeof start !== "number" || typeof end !== "number") return undefined;
  if (rowLine !== undefined && typeof rowLine !== "number") return undefined;

  const target: AskTarget = { kind, start, end, ...(rowLine === undefined ? {} : { rowLine }) };

  return target;
};

const createAskService = ({ postsDir, storeDir, gateway, blocksOf, now = Date.now }: CreateAskServiceParams) => {
  /** 번호 없는 글을 답으로 보기 전에, 에이전트가 쉬는 것을 처음 본 때 */
  const settledAt = new Map<string, { lastMessageId: string | null; at: number }>();
  const lastRefreshAt = new Map<string, number>();
  const refreshing = new Map<string, Promise<void>>();
  const recentSends: number[] = [];

  /** 글 파일은 서버가 정합니다. 페이지가 보낸 주소에서 글 이름만 읽고, 실제 위치가 글 폴더 밖이면 받지 않습니다 */
  const resolvePost = async (pagePath: unknown) => {
    const slug = typeof pagePath === "string" ? toPostSlug(pagePath) : undefined;
    if (!slug) return undefined;

    try {
      const root = await realpath(postsDir);
      const file = await realpath(path.join(root, slug, "index.mdx"));
      if (!file.startsWith(root + path.sep)) return undefined;

      return { slug, file, source: await readFile(file, "utf8") };
    } catch {
      return undefined;
    }
  };

  const storeFile = (slug: string) => path.join(storeDir, `${slug}.jsonl`);

  const readStates = async (slug: string) => {
    try {
      return toAskStates(parseRecords(await readFile(storeFile(slug), "utf8")));
    } catch {
      return [];
    }
  };

  const append = async (slug: string, record: AskRecord) => {
    await mkdir(storeDir, { recursive: true });
    await appendFile(storeFile(slug), `${JSON.stringify(record)}\n`);
  };

  const iso = () => new Date(now()).toISOString();

  const deliver = async ({ slug, file, ask }: { slug: string; file: string; ask: AskState["ask"] }) => {
    try {
      const agent = (await gateway.list())[0];
      if (!agent) throw new Error(`${gateway.describe()}를 찾지 못했습니다`);

      const lastMessage = (await gateway.timeline(agent.id).catch(() => undefined))
        ?.filter((item) => item.type === "assistant_message")
        .at(-1);
      const message = composeMessage({
        id: ask.id,
        file,
        mode: ask.mode,
        request: ask.request,
        selection: ask.selection,
        kind: ask.kind,
        target: ask.target,
        rowLine: ask.rowLine,
        before: ask.before,
        after: ask.after,
        headingPath: ask.headingPath,
      });

      await gateway.send({ agentId: agent.id, askId: ask.id, message });
      settledAt.delete(ask.id);
      await append(slug, {
        type: "delivery",
        id: ask.id,
        at: iso(),
        ok: true,
        agentId: agent.id,
        baselineMessageId: lastMessage ? (lastMessage.messageId ?? null) : null,
      });
    } catch (error) {
      await append(slug, {
        type: "delivery",
        id: ask.id,
        at: iso(),
        ok: false,
        error: error instanceof Error ? error.message : "보내지 못함",
      });
    }
  };

  /** 답을 기다리는 요청마다 에이전트의 차례 기록을 살펴, 답이 왔으면 기록에 붙입니다 */
  const refresh = async (slug: string) => {
    const waiting = (await readStates(slug)).filter((state) => state.status === "waiting");
    if (waiting.length === 0) return;

    const agents = await gateway.list();
    const timelines = new Map<string, Awaited<ReturnType<AgentGateway["timeline"]>>>();

    for (const state of waiting) {
      const agentId = state.delivery?.agentId;
      const agent = agents.find((entry) => entry.id === agentId);
      const elapsedMs = now() - Date.parse(state.delivery?.at ?? state.ask.at);

      if (!agentId || !agent) {
        if (elapsedMs >= MISSED_AFTER_MS) await append(slug, { type: "missed", id: state.ask.id, at: iso(), reason: "요청을 받은 에이전트를 찾지 못함" });
        continue;
      }

      if (!timelines.has(agentId)) timelines.set(agentId, await gateway.timeline(agentId));

      const items = timelines.get(agentId) ?? [];
      const lastMessageId = items.filter((item) => item.type === "assistant_message").at(-1)?.messageId ?? null;
      const seen = settledAt.get(state.ask.id);
      const result = findAnswer({
        id: state.ask.id,
        items,
        isAgentBusy: agent.isBusy,
        baselineMessageId: state.delivery?.baselineMessageId,
        elapsedMs,
        settled: seen && { lastMessageId: seen.lastMessageId, ageMs: now() - seen.at },
      });

      if (agent.isBusy) settledAt.delete(state.ask.id);
      else if (seen?.lastMessageId !== lastMessageId) settledAt.set(state.ask.id, { lastMessageId, at: now() });

      if (result.state === "waiting") continue;

      settledAt.delete(state.ask.id);
      await append(
        slug,
        result.state === "answered"
          ? { type: "answer", id: state.ask.id, at: iso(), text: result.text }
          : { type: "missed", id: state.ask.id, at: iso(), reason: result.reason },
      );
    }
  };

  /** 페이지가 물을 때마다 부르지만, 정한 간격보다 자주 살피지 않고 살피는 중이면 겹쳐 살피지 않습니다 */
  const refreshSoon = (slug: string) => {
    if (refreshing.has(slug) || now() - (lastRefreshAt.get(slug) ?? 0) < REFRESH_INTERVAL_MS) return;

    lastRefreshAt.set(slug, now());
    refreshing.set(
      slug,
      refresh(slug)
        .catch(() => undefined)
        .finally(() => refreshing.delete(slug)),
    );
  };

  const toView = ({ state, lines }: { state: AskState; lines: string[] }) => {
    const { ask } = state;
    const view: AskView = {
      id: ask.id,
      at: ask.at,
      mode: ask.mode,
      request: ask.request,
      selection: ask.selection,
      kind: ask.kind,
      excerpt: (ask.target?.text.split("\n").find((line) => line.trim() !== "") ?? "").trim().slice(0, 80),
      status: state.status,
      detail: state.detail,
      place: locateAsk({ lines, target: ask.target, before: ask.before, after: ask.after }),
    };

    return view;
  };

  /** 글 한 편의 지금 상태: 원본 표시값, 맨 바깥 덩이 목록, 보낸 요청과 답 */
  const state = async (pagePath: unknown): Promise<Result<PostAskState>> => {
    const post = await resolvePost(pagePath);
    if (!post) return fail(404, "글 페이지가 아니거나 글 파일을 찾지 못했습니다");

    const states = await readStates(post.slug);
    if (states.some((entry) => entry.status === "waiting")) refreshSoon(post.slug);

    const sourceKey = toSourceKey(post.source);
    const seen = blocksOf(post.file);
    const lines = toLines(post.source);

    return {
      ok: true,
      value: {
        sourceKey,
        blocks: seen?.sourceKey === sourceKey ? seen.blocks : null,
        asks: states.slice(-MAX_ASKS_PER_POST).map((entry) => toView({ state: entry, lines })),
      },
    };
  };

  /** 요청을 기록하고 에이전트에게 보냅니다. 보내지 못해도 기록은 남아 화면에서 다시 보낼 수 있습니다 */
  const send = async (input: Partial<AskInput>): Promise<Result<{ id: string }>> => {
    const post = await resolvePost(input.path);
    if (!post) return fail(404, "글 페이지가 아니거나 글 파일을 찾지 못했습니다");
    if (!isMode(input.mode)) return fail(400, "요청의 종류를 알 수 없습니다");

    const request = typeof input.request === "string" ? input.request.trim() : "";
    if (!request) return fail(400, "요청 글이 비어 있습니다");
    if (request.length > MAX_REQUEST_LENGTH) return fail(400, `요청 글은 ${MAX_REQUEST_LENGTH}자까지 보낼 수 있습니다`);

    const target = input.target === null ? null : toTarget(input.target);
    if (target === undefined) return fail(400, "누른 곳을 알 수 없습니다");

    // 줄 번호는 처리기가 마지막으로 본 원본의 것입니다. 페이지가 본 원본과 처리기가 본 원본이 모두 지금 글 파일과 같아야 줄이 맞습니다
    const isStale = toSourceKey(post.source) !== input.sourceKey || (target !== null && blocksOf(post.file)?.sourceKey !== input.sourceKey);
    if (isStale) return fail(409, "페이지를 그린 뒤 글 파일이 바뀌었습니다. 페이지를 다시 그린 뒤 눌러 주세요", true);

    const lines = toLines(post.source);
    if (target && !isRangeInside({ lines, ...target })) return fail(400, "누른 곳의 줄이 글 파일 밖입니다");
    if (target?.rowLine !== undefined && !(target.rowLine >= target.start && target.rowLine <= target.end)) return fail(400, "누른 행의 줄이 표 밖입니다");

    const at = now();
    while (recentSends.length > 0 && at - (recentSends[0] ?? 0) > BURST_WINDOW_MS) recentSends.shift();
    if (recentSends.length >= BURST_LIMIT) return fail(429, "요청을 잇달아 너무 많이 보냈습니다. 잠시 뒤에 다시 보내 주세요");
    recentSends.push(at);

    const title = parseFrontmatter(post.source).data.title;
    const ask: AskState["ask"] = {
      type: "ask",
      id: `d_${at.toString(36)}${randomBytes(3).toString("hex")}`,
      at: iso(),
      slug: post.slug,
      mode: input.mode,
      request,
      selection: typeof input.selection === "string" ? input.selection.trim().slice(0, MAX_SELECTION_LENGTH) : "",
      kind: target?.kind ?? null,
      target: target ? sliceLines({ lines, start: target.start, end: target.end }) : null,
      rowLine: target?.rowLine ?? null,
      before: target ? findNeighbors({ lines, ...target }).before : null,
      after: target ? findNeighbors({ lines, ...target }).after : null,
      headingPath: [
        ...(typeof title === "string" && title ? [title] : []),
        ...(target ? findHeadingPath({ lines, line: target.start }) : []),
      ],
    };

    await append(post.slug, ask);
    await deliver({ slug: post.slug, file: post.file, ask });

    return { ok: true, value: { id: ask.id } };
  };

  const findState = async ({ path: pagePath, id }: { path?: unknown; id?: unknown }) => {
    const post = await resolvePost(pagePath);
    if (!post || typeof id !== "string" || !ASK_ID_PATTERN.test(id)) return undefined;

    const found = (await readStates(post.slug)).find((entry) => entry.ask.id === id);

    return found && { post, found };
  };

  /** 보내지 못했거나 답을 받지 못한 요청을 같은 번호로 다시 보냅니다 */
  const retry = async (input: { path?: unknown; id?: unknown }): Promise<Result<{ id: string }>> => {
    const entry = await findState(input);
    if (!entry) return fail(404, "그 요청을 찾지 못했습니다");
    if (entry.found.status !== "failed" && entry.found.status !== "missed") return fail(409, "이미 보낸 요청입니다");

    await deliver({ slug: entry.post.slug, file: entry.post.file, ask: entry.found.ask });

    return { ok: true, value: { id: entry.found.ask.id } };
  };

  /** 요청을 화면에서 치웁니다. 기록 파일의 줄은 남습니다 */
  const dismiss = async (input: { path?: unknown; id?: unknown }): Promise<Result<{ id: string }>> => {
    const entry = await findState(input);
    if (!entry) return fail(404, "그 요청을 찾지 못했습니다");

    await append(entry.post.slug, { type: "dismiss", id: entry.found.ask.id, at: iso() });

    return { ok: true, value: { id: entry.found.ask.id } };
  };

  return { state, send, retry, dismiss, refresh };
};

export type AskService = ReturnType<typeof createAskService>;

export default createAskService;
