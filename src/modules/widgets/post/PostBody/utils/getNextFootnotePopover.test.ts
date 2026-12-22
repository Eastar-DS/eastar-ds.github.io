import { describe, expect, it } from "vitest";

import getNextFootnotePopover from "./getNextFootnotePopover";

const hoverOpened = { ref: "1", isPinned: false };
const pinned = { ref: "1", isPinned: true };

describe("getNextFootnotePopover", () => {
  it("닫혀 있을 때 번호를 누르면 고정된 상자로 연다", () => {
    expect(getNextFootnotePopover({ current: null, event: { type: "press", ref: "1" } })).toEqual(pinned);
  });

  it("마우스를 올려 연 상자의 번호를 누르면 닫지 않고 고정한다", () => {
    expect(getNextFootnotePopover({ current: hoverOpened, event: { type: "press", ref: "1" } })).toEqual(pinned);
  });

  it("고정된 상자의 번호를 다시 누르면 닫는다", () => {
    expect(getNextFootnotePopover({ current: pinned, event: { type: "press", ref: "1" } })).toBeNull();
  });

  it("열린 상자가 있을 때 다른 번호를 누르면 그 번호의 고정된 상자로 바꾼다", () => {
    expect(getNextFootnotePopover({ current: pinned, event: { type: "press", ref: "2" } })).toEqual({
      ref: "2",
      isPinned: true,
    });
    expect(getNextFootnotePopover({ current: hoverOpened, event: { type: "press", ref: "2" } })).toEqual({
      ref: "2",
      isPinned: true,
    });
  });

  it("마우스를 올리면 고정하지 않은 상자로 열고, 고정하지 않은 상자는 다른 번호로 바꾼다", () => {
    expect(getNextFootnotePopover({ current: null, event: { type: "hover", ref: "1" } })).toEqual(hoverOpened);
    expect(getNextFootnotePopover({ current: hoverOpened, event: { type: "hover", ref: "2" } })).toEqual({
      ref: "2",
      isPinned: false,
    });
  });

  it("고정된 상자가 있어도 다른 번호에 마우스를 올리면 그 번호의 고정하지 않은 상자로 바꾼다", () => {
    expect(getNextFootnotePopover({ current: pinned, event: { type: "hover", ref: "2" } })).toEqual({
      ref: "2",
      isPinned: false,
    });
  });

  it("고정된 상자의 번호에 마우스를 올리면 고정을 풀지 않는다", () => {
    expect(getNextFootnotePopover({ current: pinned, event: { type: "hover", ref: pinned.ref } })).toBe(pinned);
  });

  it("마우스가 번호와 상자 밖으로 나가면 고정하지 않은 상자만 닫는다", () => {
    expect(getNextFootnotePopover({ current: hoverOpened, event: { type: "hoverEnd" } })).toBeNull();
    expect(getNextFootnotePopover({ current: pinned, event: { type: "hoverEnd" } })).toBe(pinned);
  });

  it("상자 안을 누르거나 상자 안으로 초점이 오면 고정한다", () => {
    expect(getNextFootnotePopover({ current: hoverOpened, event: { type: "interact" } })).toEqual(pinned);
    expect(getNextFootnotePopover({ current: null, event: { type: "interact" } })).toBeNull();
  });

  it("상자 밖을 누르거나 Esc를 누르면 고정 여부와 상관없이 닫는다", () => {
    expect(getNextFootnotePopover({ current: hoverOpened, event: { type: "dismiss" } })).toBeNull();
    expect(getNextFootnotePopover({ current: pinned, event: { type: "dismiss" } })).toBeNull();
  });
});
