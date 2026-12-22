// 마크다운 처리기(Sätteri)의 mdast 플러그인입니다. 개발 서버에서만 켜집니다.
// 본문 요소에 원본 줄 번호를 붙이고, 본문 맨 바깥 덩이의 목록을 글 파일마다 기억해 둡니다.
// 제목, 표, 코드 칸, 글에 끼운 부품은 본문 부품(PostBody의 components)이 그려서 속성이 화면까지 가지 않으므로,
// 페이지가 덩이 목록과 화면의 차례를 맞춰 그 요소의 원본 줄을 알아냅니다(client/matchBlocks.ts).
import { fileURLToPath } from "node:url";

import type { SatteriProcessorOptions } from "@astrojs/markdown-satteri";

import { SOURCE_ATTRIBUTE } from "../constants.ts";
import type { AskKind, SourceBlock } from "../types.ts";
import { toSourceKey } from "./sourceLines.ts";

type MdastPluginEntry = NonNullable<SatteriProcessorOptions["mdastPlugins"]>[number];

/** 처리기가 넘기는 mdast 노드에서 쓰는 칸 */
interface MarkedNode {
  type: string;
  name?: string | null;
  value?: string;
  position?: { start: { line: number }; end: { line: number } };
  data?: object | null;
  children?: MarkedNode[];
}

/** 처리기가 넘기는 도구에서 쓰는 것 */
interface MarkContext {
  source: string;
  fileURL: URL | undefined;
  parent: (node: MarkedNode) => MarkedNode | undefined;
  setField: (node: MarkedNode, key: "data", value: Record<string, unknown>) => void;
  setAttribute: (node: MarkedNode, name: string, value: string) => void;
}

interface SeenSource {
  sourceKey: string;
  blocks: SourceBlock[];
}

const FLOW_KINDS: Record<string, AskKind> = {
  paragraph: "paragraph",
  heading: "heading",
  list: "list",
  code: "code",
  table: "table",
  blockquote: "blockquote",
  thematicBreak: "rule",
};

const isImageOnly = (node: MarkedNode) => {
  const children = (node.children ?? []).filter((child) => child.type !== "text" || (child.value ?? "").trim() !== "");

  return children.length === 1 && children[0]?.type === "image";
};

/** 화면에 한 덩이로 그려지는 노드의 종류. 각주 정의나 import 줄처럼 그 자리에 그려지지 않는 노드는 `undefined` */
const toFlowKind = (node: MarkedNode) => {
  if (node.type === "mdxJsxFlowElement") {
    const kind: AskKind = /^[a-z]/.test(node.name ?? "") ? "element" : "component";
    return kind;
  }

  if (node.type === "paragraph" && isImageOnly(node)) {
    const kind: AskKind = "image";
    return kind;
  }

  return FLOW_KINDS[node.type];
};

/**
 * 개발 서버에서 원본 줄을 표시하는 처리기 플러그인과, 그 플러그인이 본 덩이 목록을 읽는 함수를 만듭니다.
 * `enable`을 부르기 전에는 플러그인이 아무 일도 하지 않아, 빌드 결과는 이 플러그인이 없을 때와 같습니다
 */
const createSourceMarks = () => {
  const seen = new Map<string, SeenSource>();
  let isEnabled = false;

  const mark = (node: MarkedNode, context: MarkContext) => {
    if (!node.position) return;

    const parent = context.parent(node);
    // 각주 정의는 목록 항목으로 그려지지만 속성이 그 안의 문단에만 남으므로, 문단에 정의 전체의 줄을 붙입니다
    const isFootnote = parent?.type === "footnoteDefinition" && node.type === "paragraph";
    const { start, end } = (isFootnote ? parent.position : undefined) ?? node.position;
    const kind = isFootnote ? "footnote" : (toFlowKind(node) ?? node.type);
    const value = `${kind}:${start.line}:${end.line}${parent?.type === "root" ? ":top" : ""}`;

    if (node.type === "mdxJsxFlowElement") {
      // 글에 끼운 부품은 모르는 속성을 버리지만 details 같은 HTML 요소에는 그대로 붙습니다
      if (kind === "element") context.setAttribute(node, SOURCE_ATTRIBUTE, value);
      return;
    }

    const data: Record<string, unknown> = { ...node.data };
    const properties = typeof data.hProperties === "object" && data.hProperties !== null ? data.hProperties : {};

    context.setField(node, "data", { ...data, hProperties: { ...properties, [SOURCE_ATTRIBUTE]: value } });
  };

  // satteri 패키지는 이 저장소가 직접 설치한 것이 아니라 그 타입을 불러올 수 없습니다. 쓰는 칸만 위에 적어 두고 처리기 설정의 타입으로 맞춥니다
  const plugin = ((factory: { fileURL: URL | undefined }) => {
    if (!isEnabled || factory.fileURL?.protocol !== "file:") return null;

    return {
      name: "post-ask-source-marks",
      options: { position: true },
      paragraph: mark,
      list: mark,
      listItem: mark,
      tableRow: mark,
      blockquote: mark,
      mdxJsxFlowElement: mark,
      after: (root: MarkedNode, context: MarkContext) => {
        if (!context.fileURL) return;

        const blocks = (root.children ?? []).flatMap((node) => {
          const kind = toFlowKind(node);
          const block: SourceBlock | undefined = kind && node.position && { kind, start: node.position.start.line, end: node.position.end.line };

          return block ? [block] : [];
        });

        seen.set(fileURLToPath(context.fileURL), { sourceKey: toSourceKey(context.source), blocks });
      },
    };
  }) as unknown as MdastPluginEntry;

  return {
    plugin,
    enable: () => {
      isEnabled = true;
    },
    /** 처리기가 그 글 파일을 마지막으로 그릴 때 본 덩이 목록 */
    blocksOf: (file: string) => seen.get(file),
  };
};

export default createSourceMarks;
