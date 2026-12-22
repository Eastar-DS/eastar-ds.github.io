// 개발 서버로 연 글 페이지에서 문단을 눌러 글 고치는 에이전트에게 요청을 보내는 기능입니다. 쓰는 법은 docs/post-ask.md에 있습니다.
// 개발 서버(astro dev)에서만 켜집니다. 빌드에서는 처리기 플러그인이 아무 일도 하지 않고, 페이지 스크립트와 요청을 받는 길도 붙지 않습니다.
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { AstroIntegration } from "astro";

import createAskService from "./server/askService.ts";
import createAskMiddleware from "./server/middleware.ts";
import createPaseoGateway from "./server/paseoGateway.ts";
import createSourceMarks from "./server/sourceMarks.ts";

/**
 * 기기마다 다른 값은 환경 변수로 바꿉니다. 기록은 저장소 밖에 쌓습니다.
 * - `POST_ASK_DIR`: 요청 기록을 쌓는 폴더. 기본은 홈 폴더의 `.paseo/blog-reader/dev-asks`
 * - `POST_ASK_AGENT_LABEL`: 요청을 받을 에이전트의 라벨(`키=값`). 기본은 `role=blog-editor`
 * - `POST_ASK_PASEO_BIN`: `paseo` 실행 파일. 기본은 PATH의 `paseo`
 */
const readSettings = () => {
  const storeDir = process.env.POST_ASK_DIR || path.join(homedir(), ".paseo", "blog-reader", "dev-asks");

  return {
    storeDir,
    label: process.env.POST_ASK_AGENT_LABEL || "role=blog-editor",
    bin: process.env.POST_ASK_PASEO_BIN || "paseo",
  };
};

/**
 * `astro.config.ts`가 부릅니다. `integration`은 `integrations`에, `sourceMarks`는 마크다운 처리기의 `mdastPlugins`에 넣습니다.
 * 둘은 한 쌍입니다. 통합이 개발 서버일 때만 처리기 플러그인을 켜고, 플러그인이 본 덩이 목록을 요청을 받는 길이 읽습니다
 */
const createPostAsk = () => {
  const marks = createSourceMarks();
  let postsDir = "";

  const integration: AstroIntegration = {
    name: "post-ask",
    hooks: {
      "astro:config:setup": ({ command, config, injectScript }) => {
        if (command !== "dev") return;

        marks.enable();
        postsDir = fileURLToPath(new URL("./content/posts/", config.srcDir));
        injectScript("page", `import ${JSON.stringify(fileURLToPath(new URL("./scripts/postAsk/client/index.ts", config.root)))};`);
      },
      "astro:server:setup": ({ server }) => {
        if (!postsDir) return;

        const { storeDir, label, bin } = readSettings();
        const service = createAskService({
          postsDir,
          storeDir,
          gateway: createPaseoGateway({ bin, label, tempDir: path.join(storeDir, "tmp") }),
          blocksOf: marks.blocksOf,
        });

        server.middlewares.use(createAskMiddleware(service));
      },
    },
  };

  return { integration, sourceMarks: marks.plugin };
};

export default createPostAsk;
