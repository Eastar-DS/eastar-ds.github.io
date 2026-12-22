export interface FootnotePopover<Ref> {
  /** 상자를 연 각주 번호 */
  ref: Ref;
  /** 눌러서 연 상자이면 true. 마우스를 올려 연 상자만 마우스가 나가면 닫힙니다 */
  isPinned: boolean;
}

export type FootnotePopoverEvent<Ref> =
  /** 번호를 누름(마우스, 터치, Enter, Space) */
  | { type: "press"; ref: Ref }
  /** 마우스가 번호 위에 머묾 */
  | { type: "hover"; ref: Ref }
  /** 마우스가 번호와 상자 밖으로 나가 머묾 */
  | { type: "hoverEnd" }
  /** 상자 안을 누르거나 상자 안으로 초점이 옴 */
  | { type: "interact" }
  /** 상자 밖을 누름, Esc, 초점이 번호와 상자 밖으로 나감 */
  | { type: "dismiss" };

interface GetNextFootnotePopoverParams<Ref> {
  current: FootnotePopover<Ref> | null;
  event: FootnotePopoverEvent<Ref>;
}

/**
 * 각주 상자가 다음에 어떤 번호로 열려 있을지 정합니다(docs/design-system.md 7.28). null이면 닫힙니다.
 * 마우스를 올려 연 상자는 번호를 누르거나 상자 안을 누르면 고정되고, 고정된 상자는 같은 번호를 다시 눌러야 닫힙니다.
 * 고정된 상자가 있어도 다른 번호에 마우스를 올리면 그 번호의 고정하지 않은 상자로 바꿉니다. 어느 번호든 올리면 그 각주가 보이게 합니다.
 */
const getNextFootnotePopover = <Ref>({ current, event }: GetNextFootnotePopoverParams<Ref>) => {
  switch (event.type) {
    case "press":
      if (current?.ref !== event.ref) return { ref: event.ref, isPinned: true };
      return current.isPinned ? null : { ref: event.ref, isPinned: true };
    case "hover":
      if (current?.ref === event.ref) return current;
      return { ref: event.ref, isPinned: false };
    case "hoverEnd":
      return current?.isPinned ? current : null;
    case "interact":
      return current && { ref: current.ref, isPinned: true };
    case "dismiss":
      return null;
  }
};

export default getNextFootnotePopover;
