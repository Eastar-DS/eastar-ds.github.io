// 화면 요소를 만드는 작은 도구입니다. 페이지 스크립트는 React 없이 DOM만 씁니다.

type Child = Node | string | false | null | undefined;

interface ElementOptions {
  className?: string;
  text?: string;
  /** `aria-label`, `data-action` 같은 속성 */
  attributes?: Record<string, string>;
}

/** 요소 하나를 만듭니다. 글자는 늘 `textContent`로 넣어, 요청 글이나 답에 든 글자가 HTML로 풀리지 않게 합니다 */
export const element = <Tag extends keyof HTMLElementTagNameMap>(tag: Tag, options: ElementOptions = {}, children: Child[] = []) => {
  const node = document.createElement(tag);

  if (options.className) node.className = options.className;
  if (options.text !== undefined) node.textContent = options.text;
  for (const [name, value] of Object.entries(options.attributes ?? {})) node.setAttribute(name, value);
  node.append(...children.filter((child): child is Node | string => typeof child === "string" || child instanceof Node));

  return node;
};

/** 스타일을 담은 shadow DOM을 붙인 요소를 만듭니다 */
export const createShadowHost = ({ tag, css }: { tag: string; css: string }) => {
  const host = document.createElement(tag);
  const root = host.attachShadow({ mode: "open" });

  root.append(element("style", { text: css }));

  return { host, root };
};

/** 글의 빈칸을 한 칸으로 줄인 앞부분. 요소를 다시 찾는 열쇠로 씁니다 */
export const toTextKey = (node: Element) => (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 160);
