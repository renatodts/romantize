import { callService, record } from "./outside.ts";

/** One packed unit, with the measures typed in the panel. */
export interface Parcel {
  sizeId: string;
  fromCep: string;
  toCep: string;
  weightG: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  /** What is paid back if it is lost. */
  valueCents: number;
  /** Who is asking: the store's own email, which Melhor Envio requires. */
  contact: string;
}

export interface CarrierOption {
  id: string;
  name: string;
  priceCents: number;
  /** Working days on the way. */
  days: number;
}

export type QuoteShipping = (parcel: Parcel) => Promise<CarrierOption[]>;

export function melhorEnvio(token: string, base = "https://sandbox.melhorenvio.com.br"): QuoteShipping {
  return async (parcel) => {
    const answer = await callService("Melhor Envio", `${base}/api/v2/me/shipment/calculate`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "user-agent": `Romantize (${parcel.contact})` },
      body: {
        from: { postal_code: parcel.fromCep },
        to: { postal_code: parcel.toCep },
        products: [
          {
            id: parcel.sizeId,
            width: parcel.widthCm,
            height: parcel.heightCm,
            length: parcel.lengthCm,
            weight: parcel.weightG / 1000,
            insurance_value: parcel.valueCents / 100,
            quantity: 1,
          },
        ],
        options: { receipt: false, own_hand: false },
      },
    });
    // With a single service it answers the service itself, not a list.
    return (Array.isArray(answer) ? answer : [answer]).flatMap(readService);
  };
}

/** Nothing for a service that cannot take the parcel, or whose price or time cannot be read. */
function readService(value: unknown): CarrierOption[] {
  const service = record(value);
  if (service.error || service.id === undefined) return [];
  const priceCents = Math.round(Number(service.custom_price ?? service.price ?? Number.NaN) * 100);
  const days = Number(service.custom_delivery_time ?? service.delivery_time ?? Number.NaN);
  if (!(priceCents > 0) || !Number.isInteger(days) || days < 0) return [];
  const company = record(service.company).name;
  const name = [company, service.name].filter((part) => typeof part === "string" && part).join(" ");
  return [{ id: String(service.id), name: name || "Entrega", priceCents, days }];
}

/** Prices made up from the weight and the distance between the first digits of each CEP. */
export const simulatedCarriers: QuoteShipping = async ({ fromCep, toCep, weightG }) => {
  const far = Math.abs(Number(fromCep[0]) - Number(toCep[0]));
  const base = 1690 + far * 310 + Math.ceil(weightG / 500) * 150;
  return [
    { id: "simulated-pac", name: "Correios PAC", priceCents: base, days: 4 + far },
    { id: "simulated-sedex", name: "Correios SEDEX", priceCents: base * 2 - 700, days: 1 + Math.ceil(far / 3) },
  ];
};
