import type { BoardColumn } from "@romantize/core";
import { type PointerEvent as ReactPointerEvent, type RefObject, useCallback, useEffect, useRef, useState } from "react";

/** How far the pointer goes before a press is not a click any more. */
const threshold = 6;
/** How near the edge of the board makes it scroll, and by how much each time. */
const edge = 56;
const pace = 14;

export interface Drag {
  id: string;
  /** Of the card, which its copy keeps. */
  width: number;
  /** The column under the pointer. */
  over: BoardColumn | null;
}

interface Options {
  board: RefObject<HTMLElement | null>;
  onDrop: (id: string, to: BoardColumn) => void;
}

const columnAt = (x: number, y: number) =>
  (document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop as BoardColumn | undefined) ?? null;

/** Letting go of a card is not a click on what is there. */
function swallowClick() {
  const swallow = (click: Event) => {
    click.preventDefault();
    click.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", swallow, { capture: true }));
}

/**
 * Takes a card with the mouse or a pen. A finger scrolls the board, and has the menu. The copy that follows the
 * pointer is moved without drawing the board again.
 */
export function useDrag({ board, onDrop }: Options) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const place = useRef({ x: 0, y: 0 });
  const stop = useRef<() => void>(undefined);
  const dropped = useRef(onDrop);
  dropped.current = onDrop;

  const cancel = useCallback(() => stop.current?.(), []);
  useEffect(() => cancel, [cancel]);

  const copy = useRef<HTMLElement | null>(null);
  const follow = useCallback(() => {
    if (copy.current) copy.current.style.translate = `${place.current.x}px ${place.current.y}px`;
  }, []);
  /** For the copy, which is where the pointer is from its first drawing. */
  const ghost = useCallback(
    (element: HTMLElement | null) => {
      copy.current = element;
      follow();
    },
    [follow],
  );

  function start(event: ReactPointerEvent<HTMLElement>, id: string) {
    const card = event.currentTarget;
    const { target, button, pointerType, pointerId, clientX, clientY } = event;
    // What a menu of the card opens is not inside it, though React tells of it here.
    if (button !== 0 || pointerType === "touch" || !(target instanceof Element) || !card.contains(target)) return;
    if (target.closest("button, [data-actions]")) return;
    stop.current?.();
    const box = card.getBoundingClientRect();
    const grip = { x: clientX - box.left, y: clientY - box.top };
    let at = { x: clientX, y: clientY };
    let moving = false;
    let frame = 0;

    const look = () => {
      const over = columnAt(at.x, at.y);
      setDrag((before) => (before && before.over !== over ? { ...before, over } : before));
    };
    const scroll = () => {
      frame = requestAnimationFrame(scroll);
      const list = board.current;
      if (!list) return;
      const { left, right } = list.getBoundingClientRect();
      const by = at.x > right - edge ? pace : at.x < left + edge ? -pace : 0;
      if (!by) return;
      const before = list.scrollLeft;
      list.scrollLeft += by;
      if (list.scrollLeft !== before) look();
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      at = { x: next.clientX, y: next.clientY };
      place.current = { x: at.x - grip.x, y: at.y - grip.y };
      if (!moving) {
        if (Math.hypot(at.x - clientX, at.y - clientY) <= threshold) return;
        moving = true;
        window.getSelection()?.removeAllRanges();
        document.documentElement.classList.add("cursor-grabbing", "select-none");
        setDrag({ id, width: box.width, over: columnAt(at.x, at.y) });
        frame = requestAnimationFrame(scroll);
        return;
      }
      follow();
      look();
    };
    const end = (next: PointerEvent) => {
      if (next.pointerId !== pointerId) return;
      const to = moving ? columnAt(next.clientX, next.clientY) : null;
      if (moving) {
        swallowClick();
      }
      finish();
      if (to) dropped.current(id, to);
    };
    const key = (press: KeyboardEvent) => {
      if (press.key !== "Escape") return;
      press.preventDefault();
      // The button is still down.
      if (moving) window.addEventListener("pointerup", swallowClick, { once: true });
      finish();
    };
    function finish() {
      stop.current = undefined;
      cancelAnimationFrame(frame);
      document.documentElement.classList.remove("cursor-grabbing", "select-none");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("blur", finish);
      window.removeEventListener("keydown", key);
      setDrag(null);
    }
    stop.current = finish;
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("blur", finish);
    window.addEventListener("keydown", key);
  }

  return { drag, ghost, start, cancel };
}
