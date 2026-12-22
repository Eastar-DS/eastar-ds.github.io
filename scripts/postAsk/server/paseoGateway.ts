// `paseo` CLI로 글 고치는 에이전트를 찾고, 글을 보내고, 차례 기록을 읽습니다.
// 명령은 셸을 거치지 않고(execFile) 인자 배열로 넘기고, 보낼 글은 파일로 넘깁니다. 페이지에서 온 글자가 명령의 일부로 풀리지 않게 하려는 것입니다.
import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { TimelineItem } from "./findAnswer.ts";

export interface AgentInfo {
  id: string;
  isBusy: boolean;
}

/** 에이전트와 이야기하는 길. 시험에서는 가짜로 바꿔 끼웁니다 */
export interface AgentGateway {
  /** 라벨이 맞는 에이전트를 요청을 받을 차례대로 돌려줍니다. 보관한 에이전트는 없습니다 */
  list: () => Promise<AgentInfo[]>;
  timeline: (agentId: string) => Promise<TimelineItem[]>;
  send: (params: { agentId: string; askId: string; message: string }) => Promise<void>;
  /** 화면에 보일 받는 쪽 이름 */
  describe: () => string;
}

interface CreatePaseoGatewayParams {
  /** `paseo` 실행 파일 */
  bin: string;
  /** `키=값` 꼴의 라벨 */
  label: string;
  /** 보낼 글을 잠깐 두는 폴더(저장소 밖) */
  tempDir: string;
}

const COMMAND_TIMEOUT_MS = 20_000;
const TIMELINE_TAIL = 300;

const run = ({ bin, args }: { bin: string; args: string[] }) =>
  new Promise<string>((resolve, reject) => {
    // 개발 서버를 에이전트가 띄웠으면 이 값이 남아 있어, 요청이 그 에이전트가 보낸 글로 적힙니다. 이스타가 보낸 글이므로 뺍니다
    const { PASEO_AGENT_ID: _omitted, ...env } = process.env;

    execFile(bin, args, { timeout: COMMAND_TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024, env }, (error, stdout, stderr) => {
      if (!error) {
        resolve(stdout);
        return;
      }

      const isMissing = "code" in error && error.code === "ENOENT";
      const detail = isMissing ? `${path.basename(bin)} 명령을 찾지 못함` : stderr.trim().split("\n").at(-1) || error.message;

      reject(new Error(detail.slice(0, 300)));
    });
  });

const toObjects = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null)
    : [];

/**
 * `paseo ls --json`의 결과에서 요청을 받을 수 있는 에이전트를 고릅니다. 보관한 에이전트는 빼고,
 * 세션이 열려 있는 에이전트를 닫힌 에이전트보다 먼저, 그 안에서는 최근에 움직인 것을 먼저 둡니다.
 * 닫힌 에이전트도 글을 보내면 세션이 다시 열리므로 남겨 둡니다
 */
export const toAgentList = (value: unknown) =>
  toObjects(value)
    .filter((agent) => typeof agent.id === "string" && !agent.archivedAt)
    .sort((a, b) => Number(a.status === "closed") - Number(b.status === "closed") || String(b.updatedAt ?? "").localeCompare(String(a.updatedAt ?? "")))
    .map((agent) => {
      const info: AgentInfo = { id: String(agent.id), isBusy: agent.status === "running" || agent.status === "initializing" };
      return info;
    });

const createPaseoGateway = ({ bin, label, tempDir }: CreatePaseoGatewayParams) => {
  if (!/^[\w.-]+=[\w.-]+$/.test(label)) throw new Error(`라벨은 키=값 꼴이어야 합니다: ${label}`);

  const gateway: AgentGateway = {
    list: async () => toAgentList(JSON.parse(await run({ bin, args: ["ls", "--global", "--label", label, "--json"] }))),
    timeline: async (agentId) => {
      const output: unknown = JSON.parse(await run({ bin, args: ["logs", agentId, "--tail", String(TIMELINE_TAIL), "--json"] }));
      const items = typeof output === "object" && output !== null && "items" in output ? output.items : [];

      return toObjects(items).map((item) => ({
        type: String(item.type),
        text: typeof item.text === "string" ? item.text : undefined,
        messageId: typeof item.messageId === "string" ? item.messageId : undefined,
      }));
    },
    send: async ({ agentId, askId, message }) => {
      const file = path.join(tempDir, `${askId}.txt`);

      await mkdir(tempDir, { recursive: true });
      await writeFile(file, message, { mode: 0o600 });

      try {
        // 에이전트가 일하는 중이면 끊지 않고 그 차례 뒤에 받게 합니다
        await run({ bin, args: ["send", agentId, "--prompt-file", file, "--behavior", "queue", "--no-wait"] });
      } finally {
        await rm(file, { force: true });
      }
    },
    describe: () => `라벨 ${label.replace("=", ": ")}인 에이전트`,
  };

  return gateway;
};

export default createPaseoGateway;
