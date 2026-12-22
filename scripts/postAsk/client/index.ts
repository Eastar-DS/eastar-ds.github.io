// 개발 서버가 글 페이지에 넣는 스크립트입니다(scripts/postAsk/index.ts). 빌드 결과에는 들어가지 않습니다.
// 본문의 덩이를 누르면 요청 칸을 열고, 보낸 요청과 답을 누른 곳 아래에 보입니다.
import { MAX_SELECTION_LENGTH } from "../constants.ts";
import type { AskView, PostAskState } from "../types.ts";
import { dismissAsk, readState, retryAsk, sendAsk } from "./api.ts";
import { createShadowHost, element, toTextKey } from "./dom.ts";
import findCardAnchor from "./findCardAnchor.ts";
import pageCss from "./page.css?inline";
import pickTarget, { collectTopRanges, findContainer, listTopElements } from "./pickTarget.ts";
import type { Picked } from "./pickTarget.ts";
import { capturePlace, restorePlace } from "./placeKeeper.ts";
import type { Place } from "./placeKeeper.ts";
import { loadDrafts, loadFolds, loadIsOn, saveDrafts, saveFolds, saveIsOn, saveResume, takeResume } from "./storage.ts";
import uiCss from "./ui.css?inline";
import { createCard, createComposer, createDock, toCardSignature, toTargetLabel } from "./views.ts";

const POLL_MS = 2500;
const RETRY_POLL_MS = 5000;
/** 글 파일이 바뀌면 개발 서버가 페이지를 다시 그립니다. 이 시간이 지나도 그대로면 스스로 다시 그립니다 */
const STALE_RELOAD_MS = 1500;
const WHOLE_KEY = "whole";
const HOVER_ATTRIBUTE = "data-post-ask-hover";
const ACTIVE_ATTRIBUTE = "data-post-ask-active";
const HIT_ATTRIBUTE = "data-post-ask-hit";

type SlotKey = Element | "top";

interface Slot {
  host: HTMLElement;
  composerBox: HTMLElement;
  cardsBox: HTMLElement;
  signature: string;
}

/** 열어 둔 요청 칸. `picked`가 없으면 글 전체에 보내는 요청입니다 */
interface Open {
  key: string;
  picked: Picked | undefined;
  selection: string;
}

const toKey = (picked: Picked) => `${picked.kind}|${toTextKey(picked.element)}`;

const start = async (container: Element) => {
  const first = await readState();
  if (!first.ok) return;

  const pagePath = window.location.pathname;
  /** 페이지가 그려질 때의 원본 표시값. 서버는 이 값이 지금 글 파일과 다르면 요청을 받지 않습니다 */
  const pageKey = first.value.sourceKey;
  const ranges = collectTopRanges({ container, blocks: first.value.blocks ?? [] });
  const ordered = [...ranges].sort(([, a], [, b]) => a.start - b.start);
  const slots = new Map<SlotKey, Slot>();
  const drafts = loadDrafts();
  const folds = loadFolds();
  const busy = new Set<string>();
  const composer = createComposer();
  const dock = createDock();

  let server: PostAskState = first.value;
  let isOn = false;
  let isSending = false;
  let open: Open | undefined;
  let hovered: Element | undefined;
  let pressed: Range | undefined;
  let lastError = "";
  let pollTimer = 0;
  let reloadTimer = 0;

  const isStale = () => server.sourceKey !== pageKey || first.value.blocks === null;

  /** 화면 맨 위에 걸친 덩이가 제자리에 있도록, 본문에 요소를 끼우거나 빼는 일을 감쌉니다 */
  const keepPlace = (change: () => void) => {
    const place = capturePlace({ container, ranges });
    change();
    if (place) restorePlace({ container, ranges, place });
  };

  const ensureSlot = (key: SlotKey) => {
    const existing = slots.get(key);
    if (existing) return existing;

    const { host, root } = createShadowHost({ tag: "post-ask-slot", css: uiCss });
    const slot: Slot = { host, composerBox: element("div"), cardsBox: element("div", { className: "cards" }), signature: "" };

    root.append(element("div", { className: "stack" }, [slot.composerBox, slot.cardsBox]));
    root.addEventListener("click", (event) => onSlotClick(event));
    slots.set(key, slot);

    if (key === "top") {
      container.prepend(host);
    } else {
      // 요청 칸과 답은 바로 위 덩이에 딸린 것이라, 본문이 덩이 사이에 두는 간격보다 좁게 붙입니다
      host.style.marginTop = "var(--space-3)";
      key.after(host);
    }

    return slot;
  };

  const pruneSlots = () => {
    for (const [key, slot] of slots) {
      if (slot.composerBox.childElementCount > 0 || slot.cardsBox.childElementCount > 0) continue;

      slot.host.remove();
      slots.delete(key);
    }
  };

  const renderDock = () => {
    dock.setIsOn(isOn);
    dock.setIsComposing(open !== undefined);
    dock.setCounts({ total: server.asks.length, waiting: server.asks.filter((ask) => ask.status === "waiting").length });
    dock.setNotice({
      message: isStale() ? "글 파일이 바뀌었습니다. 다시 그려야 누른 곳의 줄이 맞습니다." : lastError,
      canReload: isStale(),
    });
  };

  /** 요청마다 카드를 붙일 곳을 정해, 바뀐 곳만 다시 그립니다. 기능을 꺼 두면 카드를 모두 치웁니다 */
  const renderCards = () => {
    const groups = new Map<SlotKey, { title: string; asks: AskView[] }[]>();
    const groupOf = (key: SlotKey, title: string) => {
      const list = groups.get(key) ?? [];
      const found = list.find((group) => group.title === title) ?? { title, asks: [] };

      if (!list.includes(found)) list.push(found);
      groups.set(key, list);

      return found;
    };

    for (const ask of isOn ? server.asks : []) {
      const anchor = findCardAnchor({ place: ask.place, ranges: ordered.map(([, range]) => range) });
      const node = typeof anchor === "number" ? ordered[anchor]?.[0] : undefined;

      if (node) groupOf(node, "").asks.push(ask);
      else groupOf("top", anchor === "lost" ? "자리를 찾지 못한 요청" : "글 전체에 보낸 요청").asks.push(ask);
    }

    keepPlace(() => {
      for (const key of new Set([...slots.keys(), ...groups.keys()])) {
        const list = groups.get(key) ?? [];
        const cards = list.flatMap((group) => group.asks.map((ask) => ({ ask, isFolded: folds.has(ask.id), isBusy: busy.has(ask.id) })));
        const signature = cards.map(toCardSignature).join("\n");
        if (cards.length === 0 && !slots.has(key)) continue;

        const slot = ensureSlot(key);
        if (slot.signature === signature) continue;

        slot.signature = signature;
        slot.cardsBox.replaceChildren(
          ...list.flatMap((group) => [
            ...(group.title ? [element("p", { className: "groupTitle", text: group.title })] : []),
            ...group.asks.map((ask) => createCard({ ask, isFolded: folds.has(ask.id), isBusy: busy.has(ask.id) })),
          ]),
        );
      }

      pruneSlots();
    });
  };

  const schedulePoll = (delay = POLL_MS) => {
    window.clearTimeout(pollTimer);
    if (document.hidden || !(lastError || server.asks.some((ask) => ask.status === "waiting"))) return;

    pollTimer = window.setTimeout(() => void refresh(), delay);
  };

  const refresh = async () => {
    const result = await readState();

    lastError = result.ok ? "" : result.error.message;
    if (result.ok) server = result.value;

    renderDock();
    renderCards();
    schedulePoll(result.ok ? POLL_MS : RETRY_POLL_MS);

    if (server.sourceKey !== pageKey && reloadTimer === 0) reloadTimer = window.setTimeout(() => window.location.reload(), STALE_RELOAD_MS);
  };

  const setHover = (picked: Picked | undefined) => {
    if (hovered === picked?.element) return;

    hovered?.removeAttribute(HOVER_ATTRIBUTE);
    hovered = picked?.element;
    hovered?.setAttribute(HOVER_ATTRIBUTE, "");
    dock.setHover(picked ? toTargetLabel({ kind: picked.kind, range: picked }) : "");
  };

  const rememberDraft = () => {
    if (!open) return;

    const text = composer.textarea.value;
    if (text.trim()) drafts.set(open.key, { text, mode: composer.getMode() });
    else drafts.delete(open.key);

    saveDrafts(drafts);
  };

  const closeComposer = () => {
    if (!open) return;

    rememberDraft();
    keepPlace(() => {
      open?.picked?.element.removeAttribute(ACTIVE_ATTRIBUTE);
      open = undefined;
      composer.root.remove();
      pruneSlots();
    });
    renderDock();
  };

  const openComposer = ({ picked, selection }: { picked: Picked | undefined; selection: string }) => {
    if (isSending) return;

    const key = picked ? toKey(picked) : WHOLE_KEY;

    if (open?.key !== key) {
      rememberDraft();
      keepPlace(() => {
        open?.picked?.element.removeAttribute(ACTIVE_ATTRIBUTE);
        open = { key, picked, selection };

        const draft = drafts.get(key);
        composer.textarea.value = draft?.text ?? "";
        composer.setMode(draft?.mode ?? "edit");
        composer.setNotice("");
        picked?.element.setAttribute(ACTIVE_ATTRIBUTE, "");
        ensureSlot(picked?.anchor ?? "top").composerBox.append(composer.root);
        pruneSlots();
      });
    }

    if (open) {
      open.picked = picked;
      open.selection = selection || open.selection;
      composer.setSelection(open.selection);
    }

    composer.setLabel(picked ? toTargetLabel({ kind: picked.kind, range: picked, rowLine: picked.rowLine }) : "글 전체");
    renderDock();
    composer.textarea.focus({ preventScroll: true });
    composer.root.scrollIntoView({ block: "nearest" });
  };

  const submit = async () => {
    const sent = open;
    const request = composer.textarea.value.trim();
    if (!sent || isSending) return;

    if (!request) {
      composer.setNotice("요청 글을 적어 주세요.");
      return;
    }

    if (isStale()) {
      composer.setNotice("글 파일이 바뀌었습니다. 페이지를 다시 그린 뒤 보내 주세요. 쓰던 글은 남습니다.");
      return;
    }

    isSending = true;
    composer.setIsSending(true);
    composer.setNotice("");

    const { picked } = sent;
    const result = await sendAsk({
      path: pagePath,
      sourceKey: pageKey,
      mode: composer.getMode(),
      request,
      selection: sent.selection,
      target: picked ? { kind: picked.kind, start: picked.start, end: picked.end, ...(picked.rowLine === undefined ? {} : { rowLine: picked.rowLine }) } : null,
    });

    isSending = false;
    composer.setIsSending(false);

    if (!result.ok) {
      composer.setNotice(result.error.message);
      if (result.error.isStale) void refresh();
      return;
    }

    composer.textarea.value = "";
    closeComposer();
    await refresh();
  };

  const act = async ({ id, call }: { id: string; call: (id: string) => ReturnType<typeof retryAsk> }) => {
    if (busy.has(id)) return;

    busy.add(id);
    renderCards();

    const result = await call(id);

    busy.delete(id);
    await refresh();

    if (!result.ok) {
      lastError = result.error.message;
      renderDock();
    }
  };

  const onSlotClick = (event: Event) => {
    const button = event.target instanceof Element ? event.target.closest("[data-action]") : null;
    const action = button?.getAttribute("data-action");
    const id = button?.closest("[data-id]")?.getAttribute("data-id");

    if (action === "submit") void submit();
    if (action === "close") closeComposer();
    if (!id) return;

    if (action === "retry") void act({ id, call: retryAsk });
    if (action === "dismiss") void act({ id, call: dismissAsk });

    if (action === "fold") {
      if (!folds.delete(id)) folds.add(id);

      saveFolds(folds);
      renderCards();
    }
  };

  const setIsOn = (next: boolean) => {
    isOn = next;
    saveIsOn(next);

    if (next) document.documentElement.setAttribute("data-post-ask", "on");
    else document.documentElement.removeAttribute("data-post-ask");

    for (const node of listTopElements(container)) {
      if (next && pickTarget({ target: node, container, ranges })) node.setAttribute(HIT_ATTRIBUTE, "");
      else node.removeAttribute(HIT_ATTRIBUTE);
    }

    if (!next) {
      setHover(undefined);
      closeComposer();
    }

    renderDock();
    renderCards();
    if (next) void refresh();
  };

  /** 고른 글자가 본문에 걸쳐 있으면 그 범위. 요청 칸과 답 안의 글자는 본문이 아니라서 잡히지 않습니다 */
  const readSelectedRange = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return undefined;

    const range = selection.getRangeAt(0);

    return container.contains(range.commonAncestorContainer) ? range.cloneRange() : undefined;
  };

  const toSelectedText = (range: Range | undefined) => (range?.toString() ?? "").trim().slice(0, MAX_SELECTION_LENGTH);

  // 글자를 고른 채 다른 곳을 누르면 브라우저가 누르는 순간 고른 것을 풉니다. 누르기 직전의 범위를 기억해 둡니다
  document.addEventListener(
    "pointerdown",
    () => {
      pressed = readSelectedRange();
    },
    true,
  );

  document.addEventListener("click", (event) => {
    if (!isOn || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const current = readSelectedRange();
    const start = current?.startContainer;
    const fromSelection = start instanceof Element ? start : start?.parentElement;
    const picked = pickTarget({ target: event.target, container, ranges }) ?? (current ? pickTarget({ target: fromSelection ?? null, container, ranges }) : undefined);
    if (!picked) return;

    const range = [current, pressed].find((candidate) => candidate?.intersectsNode(picked.element));

    openComposer({ picked, selection: toSelectedText(range) });
  });

  document.addEventListener("pointerover", (event) => {
    if (isOn && event.pointerType !== "touch") setHover(pickTarget({ target: event.target, container, ranges }));
  });

  composer.textarea.addEventListener("input", rememberDraft);
  composer.root.addEventListener("change", rememberDraft);
  composer.textarea.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeComposer();
      return;
    }

    // 한글을 조합하는 중의 Enter는 글자를 정하는 키라서 보내지 않습니다. Safari는 이때 isComposing 없이 keyCode 229만 줍니다
    if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;

    event.preventDefault();
    void submit();
  });

  const dockHost = createShadowHost({ tag: "post-ask-dock", css: uiCss });
  dockHost.root.append(dock.root);
  dockHost.root.addEventListener("click", (event) => {
    const action = event.target instanceof Element ? event.target.closest("[data-action]")?.getAttribute("data-action") : undefined;

    if (action === "toggle") setIsOn(!isOn);
    if (action === "whole") openComposer({ picked: undefined, selection: "" });
    if (action === "reload") window.location.reload();
  });
  document.head.append(element("style", { text: pageCss }));
  document.body.append(dockHost.host);

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) void refresh();
  });

  /** 페이지가 다시 그려지기 직전에 읽던 자리와 열어 둔 요청 칸을 남깁니다. 기능을 꺼 두면 브라우저에 맡깁니다 */
  const remember = () => {
    if (!isOn) return;

    rememberDraft();
    saveResume({
      path: pagePath,
      at: Date.now(),
      place: capturePlace({ container, ranges }),
      composer: open && { key: open.key, kind: open.picked?.kind ?? null, line: open.picked?.start ?? null, rowLine: open.picked?.rowLine ?? null, selection: open.selection },
    });
  };

  window.addEventListener("pagehide", remember);
  import.meta.hot?.on("vite:beforeFullReload", remember);

  /** 글꼴과 그림이 늦게 들어와 높이가 바뀌어도 읽던 자리에 다시 맞춥니다. 그 사이 손을 대면 그만둡니다 */
  const settle = (place: Place) => {
    const controller = new AbortController();
    const apply = () => {
      if (!controller.signal.aborted) restorePlace({ container, ranges, place });
    };

    for (const type of ["wheel", "touchstart", "keydown", "pointerdown"]) {
      window.addEventListener(type, () => controller.abort(), { once: true, passive: true, signal: controller.signal });
    }

    apply();
    window.addEventListener("load", apply, { once: true, signal: controller.signal });
    for (const delay of [100, 400, 1200]) window.setTimeout(apply, delay);
    window.setTimeout(() => controller.abort(), 1500);
  };

  /**
   * 다시 그려진 페이지에서 열어 두었던 덩이를 찾습니다. 글자가 같은 덩이가 먼저이고, 고쳐져 없으면 같은 줄에서 시작하는 같은 종류의 덩이입니다.
   * 표는 누른 행까지 같은 것을 먼저 고릅니다
   */
  const findPicked = ({ key, kind, line, rowLine }: { key: string; kind: string | null; line: number | null; rowLine: number | null }) => {
    const candidates = [...container.querySelectorAll("*")].flatMap((node) => pickTarget({ target: node, container, ranges }) ?? []);
    const distance = (picked: Picked) => Math.abs(picked.start - (line ?? picked.start)) + ((picked.rowLine ?? null) === rowLine ? 0 : 0.5);
    const sameText = candidates.filter((picked) => toKey(picked) === key).sort((a, b) => distance(a) - distance(b));

    return sameText[0] ?? candidates.find((picked) => picked.kind === kind && picked.start === line);
  };

  const resume = takeResume();

  setIsOn(loadIsOn());

  if (!isOn || !resume) return;

  if (resume.composer) {
    const picked = resume.composer.key === WHOLE_KEY ? undefined : findPicked(resume.composer);
    const draft = drafts.get(resume.composer.key);

    if (picked && draft && toKey(picked) !== resume.composer.key) {
      drafts.delete(resume.composer.key);
      drafts.set(toKey(picked), draft);
      saveDrafts(drafts);
    }

    if (picked || resume.composer.key === WHOLE_KEY) openComposer({ picked, selection: resume.composer.selection });
  }

  if (resume.place) settle(resume.place);
};

const container = findContainer();

if (container) void start(container);
