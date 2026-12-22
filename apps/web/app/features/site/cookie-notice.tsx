import { useEffect, useRef, useSyncExternalStore } from "react";
import { choiceKey } from "../../components/google-tag";

/** `unknown` on the server, and in a browser that refuses storage: nothing is asked or measured. */
type Choice = "yes" | "no" | "unanswered" | "unknown";

const changed = "cookie-choice";

function readChoice(): Choice {
  try {
    const stored = localStorage.getItem(choiceKey);
    return stored === "yes" || stored === "no" ? stored : "unanswered";
  } catch {
    return "unknown";
  }
}

function subscribe(notify: () => void) {
  const events = ["storage", "pageshow", changed];
  for (const event of events) window.addEventListener(event, notify);
  return () => {
    for (const event of events) window.removeEventListener(event, notify);
  };
}

function choose(choice: "yes" | "no") {
  try {
    localStorage.setItem(choiceKey, choice);
  } catch {
    return;
  }
  if (choice === "yes") window.loadGoogleTag?.();
  // The tag's own script listens to this one, and loads the page again if the tag is running.
  else window.dispatchEvent(new Event("storage"));
  window.dispatchEvent(new Event(changed));
}

const useChoice = () => useSyncExternalStore(subscribe, readChoice, (): Choice => "unknown");

function Buttons() {
  return (
    <div className="cookie-buttons">
      <button type="button" className="button button-line" onClick={() => choose("no")}>
        Recusar
      </button>
      <button type="button" className="button button-line" onClick={() => choose("yes")}>
        Aceitar
      </button>
    </div>
  );
}

/** Asks once. What else sits at the bottom of the screen rises by `--notice`, its height. */
export function CookieNotice() {
  const notice = useRef<HTMLElement>(null);
  const asking = useChoice() === "unanswered";

  useEffect(() => {
    const element = notice.current;
    if (!asking || !element) return;
    const { style } = document.documentElement;
    // Rounded up: a part of a pixel less would let the notice cover the edge of what it lifts.
    const measure = () => style.setProperty("--notice", `${Math.ceil(element.getBoundingClientRect().height)}px`);
    measure();
    window.addEventListener("resize", measure);
    // The letters may arrive after the notice, and change its height.
    document.fonts?.ready.then(() => element.isConnected && measure());
    return () => {
      window.removeEventListener("resize", measure);
      style.removeProperty("--notice");
    };
  }, [asking]);

  if (!asking) return null;
  return (
    <section ref={notice} className="cookie-notice" aria-label="Aviso de cookies">
      <p>
        Podemos usar cookies para medir as visitas? <a href="/privacidade#cookies">Saiba mais</a>
      </p>
      <Buttons />
    </section>
  );
}

const answers: Record<Choice, string> = {
  yes: "Você aceitou a medição de visitas.",
  no: "Você recusou a medição de visitas.",
  unanswered: "Você ainda não escolheu. A medição está desligada nas páginas da loja.",
  unknown: "A medição está desligada nas páginas da loja.",
};

/** The choice as it is now, and a way to change it. */
export function CookieChoice() {
  const choice = useChoice();
  return (
    <div className="cookie-choice">
      <p role="status">{answers[choice]}</p>
      {choice !== "unknown" && <Buttons />}
    </div>
  );
}
