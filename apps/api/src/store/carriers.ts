import { callService, record } from "./outside.ts";

/** What is sent of one size, with the measures typed in the panel for one packed unit. */
export interface PackedItem {
  sizeId: string;
  quantity: number;
  weightG: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  /** Of one unit: what is paid back if it is lost. */
  priceCents: number;
}

export interface Parcel {
  fromCep: string;
  toCep: string;
  items: PackedItem[];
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

/** Where nothing is charged or sent. Its accounts and tokens are not those of the real address. */
export const sandbox = "https://sandbox.melhorenvio.com.br";
export const production = "https://melhorenvio.com.br";

export type QuoteShipping = (parcel: Parcel) => Promise<CarrierOption[]>;

export const reais = (cents: number) => cents / 100;

/** What Melhor Envio answers for a parcel, by every service or by one. */
export async function calculate(token: string, base: string, parcel: Parcel, serviceId?: string): Promise<unknown[]> {
  const answer = await callService("Melhor Envio", `${base}/api/v2/me/shipment/calculate`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "user-agent": `Romantize (${parcel.contact})` },
    body: {
      from: { postal_code: parcel.fromCep },
      to: { postal_code: parcel.toCep },
      products: parcel.items.map((item) => ({
        id: item.sizeId,
        width: item.widthCm,
        height: item.heightCm,
        length: item.lengthCm,
        weight: item.weightG / 1000,
        insurance_value: reais(item.priceCents),
        quantity: item.quantity,
      })),
      options: { receipt: false, own_hand: false },
      ...(serviceId ? { services: serviceId } : {}),
    },
  });
  // With a single service it answers the service itself, not a list.
  return Array.isArray(answer) ? answer : [answer];
}

export function melhorEnvio(token: string, base: string): QuoteShipping {
  return async (parcel) => (await calculate(token, base, parcel)).flatMap(readService);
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
export const simulatedCarriers: QuoteShipping = async ({ fromCep, toCep, items }) => {
  const far = Math.abs(Number(fromCep[0]) - Number(toCep[0]));
  const weightG = items.reduce((sum, item) => sum + item.weightG * item.quantity, 0);
  const base = 1690 + far * 310 + Math.ceil(weightG / 500) * 150;
  return [
    { id: "simulated-pac", name: "Correios PAC", priceCents: base, days: 4 + far },
    { id: "simulated-sedex", name: "Correios SEDEX", priceCents: base * 2 - 700, days: 1 + Math.ceil(far / 3) },
  ];
};
