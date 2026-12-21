import { type MouseEvent, type ReactNode, type RefObject, useId, useRef } from "react";

/** Opens and closes a `SidePanel`. The browser returns the focus to the button that opened it. */
export function useSidePanel() {
  const ref = useRef<HTMLDialogElement>(null);
  return {
    ref,
    open: () => {
      const panel = ref.current;
      // Safari before 15.4 has no dialogs. The panel still shows, without holding the page behind it.
      if (typeof panel?.showModal === "function") panel.showModal();
      else panel?.setAttribute("open", "");
    },
    close: () => {
      const panel = ref.current;
      if (typeof panel?.close === "function") panel.close();
      else panel?.removeAttribute("open");
    },
  };
}

interface SidePanelProps {
  panel: { ref: RefObject<HTMLDialogElement | null>; close: () => void };
  title: string;
  side?: "left" | "right";
  children: ReactNode;
}

export function SidePanel({ panel, title, side = "right", children }: SidePanelProps) {
  const id = useId();
  // The content covers the whole dialog, so a click on the dialog itself landed outside of it.
  const closeOutside = (event: MouseEvent) => event.target === event.currentTarget && panel.close();
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the browser closes a dialog with Escape
    <dialog ref={panel.ref} className={`panel panel-${side}`} aria-labelledby={id} onClick={closeOutside}>
      <div className="panel-content">
        <header className="panel-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="panel-close" aria-label="Fechar" onClick={panel.close}>
            <span aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
