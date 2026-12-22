export const generalQuestion = "Olá! Gostaria de saber mais sobre as velas Romantize.";

export function candleQuestion(name: string, size: string) {
  return `Olá! Gostaria de saber mais sobre a vela ${name}, ${size}.`;
}

interface Wanted {
  quantity: number;
  candle: { name: string };
  size: { label: string };
}

/** Names what is in the bag, so that the conversation starts from there. */
export function bagQuestion(wanted: Wanted[]) {
  const names = wanted.map(({ quantity, candle, size }) => `${quantity} × ${candle.name}, ${size.label}`);
  return `Olá! Preciso de ajuda para comprar pelo site${names.length > 0 ? `: ${names.join("; ")}` : ""}.`;
}
