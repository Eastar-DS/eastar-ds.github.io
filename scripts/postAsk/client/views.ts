// 요청 칸, 답 카드, 켜고 끄는 버튼의 요소를 만듭니다. 모양은 ui.css에 있고, 여기서는 구조와 글자만 정합니다.
import { ASK_KIND_LABELS, ASK_MODE_LABELS, MAX_REQUEST_LENGTH } from "../constants.ts";
import type { AskKind, AskMode, AskView, LineRange } from "../types.ts";
import { element } from "./dom.ts";

const toLineText = ({ start, end }: LineRange) => (start === end ? `원본 ${start}줄` : `원본 ${start} ~ ${end}줄`);

/** 누른 곳을 알리는 한 줄. 예: `문단 · 원본 14줄` */
export const toTargetLabel = ({ kind, range, rowLine }: { kind: AskKind; range: LineRange; rowLine?: number }) =>
  `${ASK_KIND_LABELS[kind]} · ${toLineText(range)}${rowLine === undefined ? "" : ` · 누른 행 ${rowLine}줄`}`;

const toPlaceLabel = (ask: AskView) => {
  const kind = ask.kind ? ASK_KIND_LABELS[ask.kind] : "글 전체";

  if (ask.place.by === "target") return `${kind} · ${toLineText(ask.place)}`;
  if (ask.place.by === "before" || ask.place.by === "after") return `${kind} · 원본 ${ask.place.line}줄 ${ask.place.by === "before" ? "뒤" : "앞"}`;

  return kind;
};

const toTime = (at: string) => {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";

  const isToday = date.toDateString() === new Date().toDateString();
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;

  return isToday ? time : `${date.getMonth() + 1}월 ${date.getDate()}일 ${time}`;
};

/** 답의 글자를 넣습니다. 백틱으로 감싼 곳만 코드 글꼴로 바꾸고 나머지는 글자 그대로 둡니다 */
const toReplyNodes = (text: string) =>
  text.split(/(`[^`\n]+`)/).map((part) => (part.length > 2 && part.startsWith("`") && part.endsWith("`") ? element("code", { text: part.slice(1, -1) }) : part));

const WAITING_TEXT: Record<AskMode, string> = { edit: "보냄, 고치는 중…", question: "보냄, 답을 기다리는 중…" };

/** 요청과 답을 담은 카드. 버튼의 `data-action`과 카드의 `data-id`를 보고 누름을 처리합니다 */
export const createCard = ({ ask, isFolded, isBusy }: { ask: AskView; isFolded: boolean; isBusy: boolean }) => {
  const isBad = ask.status === "failed" || ask.status === "missed";
  const head = element("div", { className: "cardHead" }, [
    element("span", { className: `tag ${ask.mode}`, text: ASK_MODE_LABELS[ask.mode] }),
    element("span", { className: "meta", text: [toPlaceLabel(ask), toTime(ask.at)].filter(Boolean).join(" · ") }),
    element("span", { className: "grow summary", text: isFolded ? ask.request : "" }),
    element("button", {
      className: "textButton",
      text: isFolded ? "펴기" : "접기",
      attributes: { type: "button", "data-action": "fold", "aria-expanded": String(!isFolded) },
    }),
    element("button", { className: "textButton", text: "치우기", attributes: { type: "button", "data-action": "dismiss", ...(isBusy ? { disabled: "" } : {}) } }),
  ]);
  const card = element("article", { className: `card ${ask.mode}${isBad ? " bad" : ""}`, attributes: { "data-id": ask.id } }, [head]);

  if (isFolded) return card;

  if (ask.place.by === "lost" && ask.excerpt) card.append(element("p", { className: "meta", text: `누른 곳: ${ask.excerpt}` }));
  if (ask.selection) card.append(element("blockquote", { className: "quote", text: ask.selection }));
  card.append(element("p", { className: "request", text: ask.request }));

  if (ask.status === "waiting") {
    card.append(element("div", { className: "status", attributes: { role: "status" } }, [element("span", { className: "dot" }), WAITING_TEXT[ask.mode]]));
  }

  if (ask.status === "answered") card.append(element("div", { className: "reply" }, toReplyNodes(ask.detail)));

  if (isBad) {
    card.append(
      element("div", { className: "status bad", attributes: { role: "alert" } }, [
        element("span", { text: `${ask.status === "failed" ? "보내지 못했습니다" : "답을 받지 못했습니다"}${ask.detail ? `: ${ask.detail}` : ""}` }),
        element("button", { className: "lineButton", text: "다시 보내기", attributes: { type: "button", "data-action": "retry", ...(isBusy ? { disabled: "" } : {}) } }),
      ]),
    );
  }

  return card;
};

/** 카드의 내용이 바뀌었는지 견주는 값. 같으면 화면을 다시 그리지 않습니다 */
export const toCardSignature = ({ ask, isFolded, isBusy }: { ask: AskView; isFolded: boolean; isBusy: boolean }) =>
  JSON.stringify([ask.id, ask.status, ask.detail, ask.place, isFolded, isBusy]);

/** 요청 칸. 한 번 만들어 두고 누른 곳이 바뀌면 자리만 옮깁니다 */
export const createComposer = () => {
  const label = element("span", { className: "meta" });
  const quote = element("blockquote", { className: "quote" });
  const textarea = element("textarea", { attributes: { "aria-label": "요청", maxlength: String(MAX_REQUEST_LENGTH), rows: "3", enterkeyhint: "send" } });
  const notice = element("p", { className: "notice", attributes: { role: "alert" } });
  const submit = element("button", { className: "fillButton", text: "보내기", attributes: { type: "button", "data-action": "submit" } });
  const radios = (Object.keys(ASK_MODE_LABELS) as AskMode[]).map((mode) => ({ mode, input: element("input", { attributes: { type: "radio", name: "mode", value: mode } }) }));
  const root = element("div", { className: "composer", attributes: { role: "group", "aria-label": "요청 쓰기" } }, [
    element("div", { className: "row" }, [label, element("button", { className: "textButton", text: "닫기", attributes: { type: "button", "data-action": "close" } })]),
    quote,
    textarea,
    notice,
    element("div", { className: "row" }, [
      element(
        "div",
        { className: "modes", attributes: { role: "radiogroup", "aria-label": "요청의 종류" } },
        radios.map(({ mode, input }) => element("label", {}, [input, ASK_MODE_LABELS[mode]])),
      ),
      submit,
    ]),
    element("p", { className: "meta", text: "Enter 보내기 · Shift+Enter 줄바꿈 · Esc 닫기" }),
  ]);

  const getMode = () => radios.find(({ input }) => input.checked)?.mode ?? "edit";
  const setMode = (mode: AskMode) => {
    for (const radio of radios) radio.input.checked = radio.mode === mode;
    textarea.placeholder = mode === "edit" ? "어떻게 고칠지 적어 주세요" : "궁금한 것을 적어 주세요";
  };

  for (const { input, mode } of radios) input.addEventListener("change", () => setMode(mode));

  return {
    root,
    textarea,
    getMode,
    setMode,
    setLabel: (text: string) => {
      label.textContent = text;
    },
    setSelection: (text: string) => {
      quote.textContent = text;
      quote.hidden = text === "";
    },
    setNotice: (text: string) => {
      notice.textContent = text;
      notice.hidden = text === "";
    },
    setIsSending: (isSending: boolean) => {
      submit.disabled = isSending;
      submit.textContent = isSending ? "보내는 중…" : "보내기";
    },
  };
};

export type Composer = ReturnType<typeof createComposer>;

const HOVER_GUIDE = "고칠 곳을 누르면 요청 칸이 열립니다";

/** 화면 오른쪽 아래의 켜고 끄는 버튼과 안내 */
export const createDock = () => {
  const hover = element("p", { className: "hover meta", text: HOVER_GUIDE });
  const notice = element("p", { className: "notice", attributes: { role: "alert" } });
  const reload = element("button", { className: "lineButton", text: "다시 그리기", attributes: { type: "button", "data-action": "reload" } });
  const panel = element("div", { className: "panel" }, [
    hover,
    notice,
    element("div", { className: "row start" }, [element("button", { className: "lineButton", text: "글 전체에 요청", attributes: { type: "button", "data-action": "whole" } }), reload]),
  ]);
  const count = element("span", { className: "count" });
  const text = element("span");
  const toggle = element("button", { className: "toggle", attributes: { type: "button", "data-action": "toggle" } }, [text, count]);
  const root = element("div", { className: "dock" }, [panel, toggle]);

  return {
    root,
    setIsOn: (isOn: boolean) => {
      panel.hidden = !isOn;
      toggle.setAttribute("aria-pressed", String(isOn));
      text.textContent = isOn ? "고치기 요청 끄기" : "고치기 요청";
    },
    /** 치우지 않은 요청의 수와 그 가운데 답을 기다리는 수 */
    setCounts: ({ total, waiting }: { total: number; waiting: number }) => {
      count.hidden = total === 0;
      count.textContent = waiting > 0 ? `${total} · 기다리는 중 ${waiting}` : String(total);
    },
    /** 요청 칸을 연 동안인지. 휴대폰 폭에서는 이때 버튼을 숨깁니다 */
    setIsComposing: (isComposing: boolean) => {
      root.classList.toggle("composing", isComposing);
    },
    /** 올려 둔 덩이의 종류와 원본 줄. 올려 둔 곳이 없으면 짧은 안내를 보입니다 */
    setHover: (value: string) => {
      hover.textContent = value || HOVER_GUIDE;
      hover.classList.toggle("meta", value === "");
    },
    setNotice: ({ message, canReload }: { message: string; canReload: boolean }) => {
      notice.textContent = message;
      notice.hidden = message === "";
      reload.hidden = !canReload;
    },
  };
};

export type Dock = ReturnType<typeof createDock>;
