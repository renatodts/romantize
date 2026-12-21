import type { CandleSlug, NatalContactPayload } from "@romantize/core";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Logo } from "../../components/logo";
import { readingAsset } from "./reading";
import { WhatsappField } from "./whatsapp-field";

const storageKey = "romantize-natal-contact";
const saveTimeout = 8000;

function wasSeen() {
  try {
    return localStorage.getItem(storageKey) === "1";
  } catch {
    return false;
  }
}

function remember() {
  try {
    localStorage.setItem(storageKey, "1");
  } catch {
    // Private mode can reject storage. The reading still opens.
  }
}

function returnToTop() {
  const pin = () => window.scrollTo(0, 0);
  pin();
  // Closing restores the scroll position from behind the modal after the close event.
  // Pin again once that restoration has run.
  requestAnimationFrame(pin);
  setTimeout(pin, 50);
}

async function save(contact: NatalContactPayload) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), saveTimeout);
  try {
    await fetch("/api/natal-contact", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(contact),
      signal: controller.signal,
    });
  } catch {
    // A failed or slow save must not keep the reading closed.
  } finally {
    clearTimeout(timer);
  }
}

/** Asks for the visitor's contact over a reading, once per browser. */
export function ContactDialog({ slug }: { slug: CandleSlug }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sending = useRef(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const element = dialog.current;
    // Browsers without showModal go straight to the reading.
    if (!element || typeof element.showModal !== "function") return;
    if (!element.open && !wasSeen()) element.showModal();
  }, []);

  const close = () => dialog.current?.close();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);

    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    const contact = {
      name: field("name"),
      email: field("email"),
      whatsapp: field("whatsapp"),
      candle: slug,
    };
    if (contact.name || contact.email || contact.whatsapp) await save(contact);
    close();
  }

  return (
    <dialog
      ref={dialog}
      className="contact"
      id="contato"
      aria-labelledby="contato-titulo"
      onClose={() => {
        remember();
        returnToTop();
      }}
    >
      <form className="contact-card" noValidate onSubmit={submit}>
        <Logo className="logo" src={readingAsset(slug, "logo.svg")} />
        <p className="contact-lead" id="contato-titulo">
          A sua vela chegou.
        </p>
        <p className="contact-phrase">
          Aproveite a sua vela Romantize e tenha um tempo devocional iluminado neste Natal. Queremos te
          conhecer melhor:
        </p>
        <label>
          Seu nome <input name="name" type="text" autoComplete="name" maxLength={80} />
        </label>
        <label>
          E-mail{" "}
          <input
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={120}
          />
        </label>
        <label>
          WhatsApp <WhatsappField name="whatsapp" />
        </label>
        <p className="contact-consent">Concordo em receber novidades da Romantize.</p>
        <button type="submit" disabled={busy}>
          Continuar
        </button>
        <button type="button" className="decline" onClick={close}>
          Não tenho interesse
        </button>
      </form>
    </dialog>
  );
}
