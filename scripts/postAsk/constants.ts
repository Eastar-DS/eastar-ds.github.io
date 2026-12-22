// 개발 서버의 글 고치기 요청 기능이 서버 쪽과 페이지 쪽에서 함께 쓰는 값입니다.
// 페이지 스크립트도 불러오므로 Node 모듈을 쓰지 않습니다.

/** 개발 서버가 요청을 받는 주소의 앞부분. 글 주소와 겹치지 않게 밑줄 두 개로 시작합니다 */
export const ENDPOINT_BASE = "/__post-ask";

/**
 * 페이지가 요청마다 붙이는 머리말. 다른 사이트의 페이지는 이 머리말을 붙이면 브라우저가 먼저 허락을 묻는데(preflight),
 * 서버가 허락하지 않으므로 요청이 오지 않습니다
 */
export const REQUEST_HEADER = "x-post-ask";

/** 본문 요소에 붙이는 원본 줄 표시. 값은 `종류:첫 줄:끝 줄`이고 본문 맨 바깥 덩이면 끝에 `:top`이 붙습니다 */
export const SOURCE_ATTRIBUTE = "data-post-ask-src";

/** 요청 글의 글자 수 상한 */
export const MAX_REQUEST_LENGTH = 4000;

/** 함께 보내는 고른 글의 글자 수 상한 */
export const MAX_SELECTION_LENGTH = 2000;

/** 에이전트에게 보내는 원본 글자의 상한. Paseo 읽는 화면의 요청과 같은 값입니다 */
export const MAX_SOURCE_TEXT_LENGTH = 2000;

/** 요청 본문의 바이트 상한 */
export const MAX_BODY_BYTES = 64 * 1024;

/** 한 글에서 화면에 돌려주는 요청 수 */
export const MAX_ASKS_PER_POST = 100;

/** 누른 곳의 종류와 에이전트에게 적어 보내는 이름 */
export const ASK_KIND_LABELS = {
  paragraph: "문단",
  heading: "제목",
  list: "목록",
  listItem: "목록 항목",
  code: "코드 칸",
  table: "표",
  blockquote: "인용",
  image: "그림",
  footnote: "각주 정의",
  component: "컴포넌트",
  element: "HTML 요소",
  rule: "구분선",
} as const;

/** 요청의 종류와 화면에 보이는 이름 */
export const ASK_MODE_LABELS = {
  edit: "고쳐 줘",
  question: "질문",
} as const;

/** 요청 번호의 꼴. Paseo 읽는 화면의 질문 번호(`q_`)와 겹치지 않게 `d_`로 시작합니다 */
export const ASK_ID_PATTERN = /^d_[a-z0-9]{6,20}$/;
