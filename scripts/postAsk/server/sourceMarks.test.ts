import { pathToFileURL } from "node:url";

import { describe, expect, it } from "vitest";

import createSourceMarks from "./sourceMarks.ts";
import { toSourceKey } from "./sourceLines.ts";

interface Node {
  type: string;
  name?: string;
  value?: string;
  position?: { start: { line: number }; end: { line: number } };
  data?: Record<string, unknown>;
  attributes?: Record<string, string>;
  children?: Node[];
}

type Visitor = (node: Node, context: unknown) => void;
type Plugin = Record<string, Visitor> | null;

const FILE = "/repo/src/content/posts/sample-post/index.mdx";
const SOURCE = "\n\n\n\n첫 문단\n";

const node = (type: string, start: number, end: number, extra: Partial<Node> = {}): Node => ({ type, position: { start: { line: start }, end: { line: end } }, ...extra });

/** 처리기가 문서 하나를 도는 것을 흉내 냅니다: 노드마다 방문자를 부르고 끝에 `after`를 부릅니다 */
const run = ({ marks, root }: { marks: ReturnType<typeof createSourceMarks>; root: Node }) => {
  const factory = marks.plugin as unknown as (context: { fileURL: URL | undefined }) => Plugin;
  const plugin = factory({ fileURL: pathToFileURL(FILE) });
  if (!plugin) return false;

  const parents = new Map<Node, Node>();
  const context = {
    source: SOURCE,
    fileURL: pathToFileURL(FILE),
    parent: (child: Node) => parents.get(child),
    setField: (target: Node, key: "data", value: Record<string, unknown>) => {
      target[key] = value;
    },
    setAttribute: (target: Node, name: string, value: string) => {
      target.attributes = { ...target.attributes, [name]: value };
    },
  };
  const visit = (current: Node) => {
    for (const child of current.children ?? []) {
      parents.set(child, current);
      plugin[child.type]?.(child, context);
      visit(child);
    }
  };

  visit(root);
  plugin.after?.(root, context);

  return true;
};

const markOf = (target: Node | undefined) => (target?.data?.hProperties as Record<string, unknown> | undefined)?.["data-post-ask-src"] ?? target?.attributes?.["data-post-ask-src"];

describe("createSourceMarks", () => {
  it("켜기 전에는 플러그인이 아무 일도 하지 않는다. 빌드에서는 켜지 않는다", () => {
    const marks = createSourceMarks();
    const paragraph = node("paragraph", 5, 5);

    expect(run({ marks, root: { type: "root", children: [paragraph] } })).toBe(false);
    expect(paragraph.data).toBeUndefined();
    expect(marks.blocksOf(FILE)).toBeUndefined();
  });

  it("문단, 목록, 목록 항목, 표의 행, 인용에 원본 줄을 붙이고 본문 맨 바깥 덩이에는 top을 붙인다", () => {
    const marks = createSourceMarks();
    const item = node("listItem", 8, 9, { children: [node("paragraph", 8, 9)] });
    const row = node("tableRow", 13, 13);
    const root: Node = {
      type: "root",
      children: [
        node("paragraph", 5, 5, { data: { hProperties: { className: "lead" } } }),
        node("list", 7, 9, { children: [item] }),
        node("table", 11, 13, { children: [row] }),
        node("blockquote", 15, 15, { children: [node("paragraph", 15, 15)] }),
      ],
    };

    marks.enable();
    run({ marks, root });

    expect(root.children?.[0]?.data?.hProperties).toEqual({ className: "lead", "data-post-ask-src": "paragraph:5:5:top" });
    expect(markOf(root.children?.[1])).toBe("list:7:9:top");
    expect(markOf(item)).toBe("listItem:8:9");
    expect(markOf(item.children?.[0])).toBe("paragraph:8:9");
    expect(markOf(row)).toBe("tableRow:13:13");
    expect(markOf(root.children?.[2])).toBeUndefined();
    expect(markOf(root.children?.[3])).toBe("blockquote:15:15:top");
  });

  it("각주 정의 안의 문단에는 정의 전체의 줄을, 그림만 든 문단에는 그림 종류를 붙인다", () => {
    const marks = createSourceMarks();
    const footnote = node("paragraph", 20, 20);
    const image = node("paragraph", 17, 17, { children: [{ type: "image" }, { type: "text", value: "\n" }] });

    marks.enable();
    run({ marks, root: { type: "root", children: [image, node("footnoteDefinition", 20, 22, { children: [footnote] })] } });

    expect(markOf(footnote)).toBe("footnote:20:22");
    expect(markOf(image)).toBe("image:17:17:top");
  });

  it("HTML 요소에는 속성을 붙이고 글에 끼운 부품에는 붙이지 않는다", () => {
    const marks = createSourceMarks();
    const details = node("mdxJsxFlowElement", 30, 34, { name: "details" });
    const figure = node("mdxJsxFlowElement", 36, 40, { name: "Figure" });

    marks.enable();
    run({ marks, root: { type: "root", children: [details, figure] } });

    expect(markOf(details)).toBe("element:30:34:top");
    expect(markOf(figure)).toBeUndefined();
  });

  it("본문 맨 바깥 덩이의 목록과 원본 표시값을 글 파일마다 기억한다. 그 자리에 그려지지 않는 노드는 뺀다", () => {
    const marks = createSourceMarks();
    const root: Node = {
      type: "root",
      children: [
        node("mdxjsEsm", 4, 4),
        node("paragraph", 5, 5),
        node("heading", 7, 7),
        node("code", 9, 12),
        node("mdxJsxFlowElement", 14, 16, { name: "Callout" }),
        node("thematicBreak", 18, 18),
        node("footnoteDefinition", 20, 20, { children: [node("paragraph", 20, 20)] }),
      ],
    };

    marks.enable();
    run({ marks, root });

    expect(marks.blocksOf(FILE)).toEqual({
      sourceKey: toSourceKey(SOURCE),
      blocks: [
        { kind: "paragraph", start: 5, end: 5 },
        { kind: "heading", start: 7, end: 7 },
        { kind: "code", start: 9, end: 12 },
        { kind: "component", start: 14, end: 16 },
        { kind: "rule", start: 18, end: 18 },
      ],
    });
  });
});
