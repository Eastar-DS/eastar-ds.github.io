// 개발 서버가 글 고치기 요청을 받는 길입니다. 개발 서버에만 붙고, 받아도 되는 요청인지 먼저 가립니다(checkRequest).
import type { IncomingMessage, ServerResponse } from "node:http";

import { ENDPOINT_BASE, MAX_BODY_BYTES } from "../constants.ts";
import type { PostAskError } from "../types.ts";
import type { AskService } from "./askService.ts";
import checkRequest from "./checkRequest.ts";

const reply = (response: ServerResponse, status: number, body: unknown) => {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
};

const refuse = (response: ServerResponse, status: number, message: string) => {
  const error: PostAskError = { message };
  reply(response, status, error);
};

const readJson = (request: IncomingMessage) =>
  new Promise<Record<string, unknown> | undefined>((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;

    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY_BYTES) chunks.push(chunk);
    });
    request.on("error", () => resolve(undefined));
    request.on("end", () => {
      if (size > MAX_BODY_BYTES) {
        resolve(undefined);
        return;
      }

      try {
        const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolve(typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined);
      } catch {
        resolve(undefined);
      }
    });
  });

/** `/__post-ask/` 아래의 요청만 맡고 나머지는 개발 서버에 넘깁니다 */
const createAskMiddleware = (service: AskService) => (request: IncomingMessage, response: ServerResponse, next: () => void) => {
  const url = new URL(request.url ?? "/", "http://localhost");

  if (!url.pathname.startsWith(`${ENDPOINT_BASE}/`)) {
    next();
    return;
  }

  const refusal = checkRequest({ method: request.method ?? "", headers: request.headers, remoteAddress: request.socket.remoteAddress });

  if (refusal) {
    refuse(response, 403, refusal);
    return;
  }

  const action = url.pathname.slice(ENDPOINT_BASE.length + 1);

  const handle = async () => {
    if (request.method === "GET") {
      if (action !== "state") return refuse(response, 404, "모르는 주소입니다");

      const result = await service.state(url.searchParams.get("path"));
      return result.ok ? reply(response, 200, result.value) : reply(response, result.status, result.error);
    }

    if (action !== "send" && action !== "retry" && action !== "dismiss") return refuse(response, 404, "모르는 주소입니다");

    const body = await readJson(request);
    if (!body) return refuse(response, 400, "요청 본문을 읽지 못했습니다");

    const result = await service[action](body);
    return result.ok ? reply(response, 200, result.value) : reply(response, result.status, result.error);
  };

  handle().catch(() => refuse(response, 500, "개발 서버에서 요청을 처리하지 못했습니다"));
};

export default createAskMiddleware;
