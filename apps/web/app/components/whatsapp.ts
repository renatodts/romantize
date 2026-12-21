export const whatsappPhone = { digits: "5548936182576", display: "+55 48 93618-2576" };

export const generalQuestion = "Olá! Gostaria de saber mais sobre as velas Romantize.";

export function candleQuestion(name: string, size: string) {
  return `Olá! Gostaria de saber mais sobre a vela ${name}, ${size}.`;
}

/** Opens a conversation with the store, with the message already typed. */
export function whatsappUrl(message: string) {
  return `https://wa.me/${whatsappPhone.digits}?text=${encodeURIComponent(message)}`;
}
