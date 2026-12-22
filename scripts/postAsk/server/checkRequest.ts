// 요청을 받아도 되는지 가리는 순수 함수입니다.
// 이 길로 들어온 글은 권한 확인 없이 도는 에이전트에게 가므로, 이 기기에서 연 개발 서버 페이지가 보낸 요청만 받습니다.
import { REQUEST_HEADER } from "../constants.ts";

interface CheckRequestParams {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  /** 연결해 온 쪽의 주소 */
  remoteAddress: string | undefined;
}

const LOOPBACK_ADDRESSES = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

const toHostname = (host: string) => (host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0]);

/**
 * 받지 않을 요청이면 까닭을, 받을 요청이면 `undefined`를 돌려줍니다.
 * - 이 기기에서 온 연결이고 주소창의 호스트도 이 기기일 때만 받습니다. 다른 이름을 이 기기로 돌려놓는 수법(DNS rebinding)을 막습니다.
 * - 다른 사이트의 페이지가 보낸 요청은 받지 않습니다. 브라우저가 붙이는 `Origin`과 `Sec-Fetch-Site`로 가리고,
 *   따로 붙여야 하는 머리말과 JSON 본문을 요구해 폼 전송 같은 단순 요청으로는 닿지 못하게 합니다.
 */
const checkRequest = ({ method, headers, remoteAddress }: CheckRequestParams) => {
  if (!remoteAddress || !LOOPBACK_ADDRESSES.has(remoteAddress)) return "이 기기에서 온 요청만 받습니다";

  const host = first(headers.host) ?? "";
  if (!LOOPBACK_HOSTNAMES.has(toHostname(host) ?? "")) return "이 기기의 주소로 연 페이지에서만 받습니다";

  if (method !== "GET" && method !== "POST") return "GET과 POST만 받습니다";
  if (first(headers[REQUEST_HEADER]) !== "1") return "개발 서버 페이지가 보낸 요청이 아닙니다";

  const fetchSite = first(headers["sec-fetch-site"]);
  if (fetchSite !== undefined && fetchSite !== "same-origin") return "같은 출처의 요청만 받습니다";

  const origin = first(headers.origin);
  if (origin !== undefined && origin !== `http://${host}`) return "같은 출처의 요청만 받습니다";

  if (method === "POST") {
    if (origin === undefined) return "같은 출처의 요청만 받습니다";
    if (!(first(headers["content-type"]) ?? "").startsWith("application/json")) return "JSON 본문만 받습니다";
  }

  return undefined;
};

export default checkRequest;
