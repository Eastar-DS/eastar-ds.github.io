import { describe, expect, it } from "vitest";

import checkRequest from "./checkRequest.ts";

const PAGE_HEADERS = { host: "localhost:4322", "x-post-ask": "1", "sec-fetch-site": "same-origin" };
const POST_HEADERS = { ...PAGE_HEADERS, origin: "http://localhost:4322", "content-type": "application/json" };

describe("checkRequest", () => {
  it("이 기기에서 연 개발 서버 페이지의 요청은 받는다", () => {
    expect(checkRequest({ method: "GET", headers: PAGE_HEADERS, remoteAddress: "127.0.0.1" })).toBeUndefined();
    expect(checkRequest({ method: "POST", headers: POST_HEADERS, remoteAddress: "::1" })).toBeUndefined();
    expect(checkRequest({ method: "POST", headers: { ...POST_HEADERS, host: "[::1]:4322", origin: "http://[::1]:4322" }, remoteAddress: "::ffff:127.0.0.1" })).toBeUndefined();
  });

  it("다른 기기에서 온 연결은 받지 않는다", () => {
    expect(checkRequest({ method: "GET", headers: PAGE_HEADERS, remoteAddress: "192.168.0.7" })).toBe("이 기기에서 온 요청만 받습니다");
    expect(checkRequest({ method: "GET", headers: PAGE_HEADERS, remoteAddress: undefined })).toBe("이 기기에서 온 요청만 받습니다");
  });

  it("다른 이름을 이 기기로 돌려놓고 연 페이지는 받지 않는다", () => {
    expect(checkRequest({ method: "GET", headers: { ...PAGE_HEADERS, host: "evil.example:4322" }, remoteAddress: "127.0.0.1" })).toBe("이 기기의 주소로 연 페이지에서만 받습니다");
  });

  it("페이지가 붙이는 머리말이 없으면 받지 않는다", () => {
    expect(checkRequest({ method: "GET", headers: { host: "localhost:4322" }, remoteAddress: "127.0.0.1" })).toBe("개발 서버 페이지가 보낸 요청이 아닙니다");
  });

  it("다른 사이트의 페이지가 보낸 요청은 받지 않는다", () => {
    const refusal = "같은 출처의 요청만 받습니다";

    expect(checkRequest({ method: "POST", headers: { ...POST_HEADERS, "sec-fetch-site": "cross-site" }, remoteAddress: "127.0.0.1" })).toBe(refusal);
    expect(checkRequest({ method: "POST", headers: { ...POST_HEADERS, origin: "https://evil.example" }, remoteAddress: "127.0.0.1" })).toBe(refusal);
    expect(checkRequest({ method: "POST", headers: { ...POST_HEADERS, origin: "http://localhost:9999" }, remoteAddress: "127.0.0.1" })).toBe(refusal);
    expect(checkRequest({ method: "POST", headers: { ...POST_HEADERS, origin: undefined }, remoteAddress: "127.0.0.1" })).toBe(refusal);
  });

  it("JSON이 아닌 본문과 다른 메서드는 받지 않는다", () => {
    expect(checkRequest({ method: "POST", headers: { ...POST_HEADERS, "content-type": "text/plain" }, remoteAddress: "127.0.0.1" })).toBe("JSON 본문만 받습니다");
    expect(checkRequest({ method: "DELETE", headers: POST_HEADERS, remoteAddress: "127.0.0.1" })).toBe("GET과 POST만 받습니다");
  });
});
