import { useRef } from "react";
import { editWhatsapp } from "./whatsapp-format";

/** Phone field that groups the digits as the visitor types, without moving the caret. */
export function WhatsappField({ name }: { name: string }) {
  const previous = useRef("");

  function format(input: HTMLInputElement) {
    const raw = input.value;
    const { value, caret } = editWhatsapp(previous.current, raw, input.selectionStart ?? raw.length);
    if (value !== raw) {
      input.value = value;
      input.setSelectionRange(caret, caret);
    }
    previous.current = value;
  }

  return (
    <input
      name={name}
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      maxLength={32}
      onInput={(event) => {
        // Rewriting the value while a keyboard is composing would break the composition.
        if (!(event.nativeEvent as InputEvent).isComposing) format(event.currentTarget);
      }}
      onBlur={(event) => format(event.currentTarget)}
    />
  );
}
