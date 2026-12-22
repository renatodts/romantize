export const generalQuestion = "Olá! Gostaria de saber mais sobre as velas Romantize.";

export function candleQuestion(name: string, size: string) {
  return `Olá! Gostaria de saber mais sobre a vela ${name}, ${size}.`;
}

export function purchaseQuestion(name: string, size: string) {
  return `Olá! Preciso de ajuda para comprar a vela ${name}, ${size}, pelo site.`;
}

export function orderQuestion(number: number) {
  return `Olá! Preciso de ajuda com o pedido ${number}.`;
}

/** Opens a conversation with the store, with the message already typed. */
export function whatsappUrl(digits: string, message: string) {
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
