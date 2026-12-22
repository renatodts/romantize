import { type CardForm, cardTypes, mostInstallments } from "@romantize/core";

/** The parts of Mercado Pago's Card Payment Brick that this site uses. */
interface Brick {
  unmount(): void;
}

interface BrickSettings {
  initialization: { amount: number; payer: { email: string } };
  customization: { paymentMethods: { minInstallments: number; maxInstallments: number } };
  callbacks: {
    onReady(): void;
    onSubmit(
      form: { token: string; payment_method_id: string; installments: number },
      more?: { paymentTypeId?: string },
    ): Promise<void>;
    onError(error: { type?: string }): void;
  };
}

interface MercadoPagoWindow {
  MercadoPago?: new (
    publicKey: string,
    options: { locale: string },
  ) => { bricks(): { create(kind: "cardPayment", container: string, settings: BrickSettings): Promise<Brick> } };
}

const address = "https://sdk.mercadopago.com/js/v2";
const patience = 20_000;
let script: Promise<void> | undefined;

/** Loads their script once, and only when someone wants to pay by card. */
function load() {
  script ??= new Promise<void>((resolve, reject) => {
    const element = document.createElement("script");
    element.src = address;
    element.onload = () => resolve();
    element.onerror = () => reject(new Error("the card form did not load"));
    document.head.append(element);
  }).catch((error) => {
    script = undefined;
    throw error;
  });
  return script;
}

interface CardFormOptions {
  publicKey: string;
  container: string;
  cents: number;
  onReady: () => void;
  onCard: (card: CardForm) => Promise<void>;
  onBroken: () => void;
}

/**
 * Opens Mercado Pago's own form. What is typed there stays in their frames, and the site gets a token.
 * Answers how to close it.
 */
export function openCardForm({ publicKey, container, cents, onReady, onCard, onBroken }: CardFormOptions) {
  let brick: Brick | undefined;
  let closed = false;
  let ready = false;
  const broken = () => {
    clearTimeout(waiting);
    if (!closed && !ready) onBroken();
  };
  const waiting = setTimeout(broken, patience);
  void load()
    .then(async () => {
      const { MercadoPago } = window as MercadoPagoWindow;
      if (!MercadoPago) throw new Error("no card form in the script");
      if (closed) return;
      brick = await new MercadoPago(publicKey, { locale: "pt-BR" }).bricks().create("cardPayment", container, {
        // Mercado Pago's own test payer, as in every payment of the test store.
        initialization: { amount: cents / 100, payer: { email: "test_payer@example.com" } },
        customization: { paymentMethods: { minInstallments: 1, maxInstallments: mostInstallments } },
        callbacks: {
          onReady() {
            ready = true;
            clearTimeout(waiting);
            if (!closed) onReady();
          },
          onSubmit: ({ token, payment_method_id: method, installments }, more) =>
            onCard({
              token,
              method,
              type: cardTypes.find((type) => type === more?.paymentTypeId) ?? "credit_card",
              installments: Number(installments) || 1,
            }),
          onError: ({ type }) => type === "critical" && broken(),
        },
      });
      if (closed) brick.unmount();
    })
    .catch(broken);
  return () => {
    closed = true;
    clearTimeout(waiting);
    brick?.unmount();
  };
}
