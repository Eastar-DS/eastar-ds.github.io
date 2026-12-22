// 브라우저에 남기는 값입니다. 켜 둔 상태와 접어 둔 답은 브라우저를 닫아도 남고, 쓰던 글과 읽던 자리는 그 탭에만 남습니다.
import type { AskMode } from "../types.ts";
import type { Place } from "./placeKeeper.ts";

export interface Draft {
  text: string;
  mode: AskMode;
}

/** 페이지가 다시 그려지기 직전에 남기는 값 */
export interface Resume {
  path: string;
  at: number;
  place: Place | undefined;
  /** 열어 둔 요청 칸. 다시 그려진 페이지에서 같은 덩이를 찾아 다시 엽니다 */
  composer: { key: string; kind: string | null; line: number | null; rowLine: number | null; selection: string } | undefined;
}

const KEYS = { on: "post-ask:on", folds: "post-ask:folds", drafts: "post-ask:drafts", resume: "post-ask:resume" } as const;
const MAX_FOLDS = 300;
const MAX_DRAFTS = 40;

const read = <T>(storage: Storage, key: string, fallback: T) => {
  try {
    const raw = storage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
};

const write = (storage: Storage, key: string, value: unknown) => {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // 저장 공간을 쓸 수 없는 브라우저에서는 남기지 않습니다
  }
};

export const loadIsOn = () => read<boolean>(localStorage, KEYS.on, false) === true;
export const saveIsOn = (isOn: boolean) => write(localStorage, KEYS.on, isOn);

export const loadFolds = () => new Set(read<string[]>(localStorage, KEYS.folds, []));
export const saveFolds = (folds: Set<string>) => write(localStorage, KEYS.folds, [...folds].slice(-MAX_FOLDS));

export const loadDrafts = () => new Map(Object.entries(read<Record<string, Draft>>(sessionStorage, KEYS.drafts, {})));
export const saveDrafts = (drafts: Map<string, Draft>) => write(sessionStorage, KEYS.drafts, Object.fromEntries([...drafts].slice(-MAX_DRAFTS)));

export const saveResume = (resume: Resume) => write(sessionStorage, KEYS.resume, resume);

/** 남겨 둔 값을 한 번만 읽습니다. 다른 글이거나 오래된 값이면 버립니다 */
export const takeResume = () => {
  const resume = read<Resume | null>(sessionStorage, KEYS.resume, null);
  sessionStorage.removeItem(KEYS.resume);

  return resume && resume.path === window.location.pathname && Date.now() - resume.at < 30_000 ? resume : undefined;
};
