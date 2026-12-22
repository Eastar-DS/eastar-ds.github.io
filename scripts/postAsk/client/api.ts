// 개발 서버의 요청을 받는 길(server/middleware.ts)을 부릅니다.
import { ENDPOINT_BASE, REQUEST_HEADER } from "../constants.ts";
import type { AskInput, PostAskError, PostAskState } from "../types.ts";

type Reply<T> = { ok: true; value: T } | { ok: false; error: PostAskError };

const call = async <T>({ action, body }: { action: string; body?: object }): Promise<Reply<T>> => {
  try {
    const response = await fetch(`${ENDPOINT_BASE}/${action}`, {
      method: body ? "POST" : "GET",
      headers: { [REQUEST_HEADER]: "1", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body && JSON.stringify(body),
    });
    const data: unknown = await response.json();

    return response.ok ? { ok: true, value: data as T } : { ok: false, error: data as PostAskError };
  } catch {
    return { ok: false, error: { message: "개발 서버에 닿지 못했습니다" } };
  }
};

export const readState = () => call<PostAskState>({ action: `state?path=${encodeURIComponent(window.location.pathname)}` });
export const sendAsk = (input: AskInput) => call<{ id: string }>({ action: "send", body: input });
export const retryAsk = (id: string) => call<{ id: string }>({ action: "retry", body: { path: window.location.pathname, id } });
export const dismissAsk = (id: string) => call<{ id: string }>({ action: "dismiss", body: { path: window.location.pathname, id } });
