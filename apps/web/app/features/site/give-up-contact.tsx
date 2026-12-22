import { useContext } from "react";
import { giveUpQuestion } from "../../components/whatsapp";
import { WhatsappButton, WhatsappNumber } from "../../components/whatsapp-button";
import type { SiteCatalog } from "./catalog-reader";

interface GiveUpContactProps {
  store: SiteCatalog["store"];
  /** Left out where the page is not about one order. */
  order?: number;
}

/** Goes in the middle of a sentence, and says how to give up a paid purchase with what the store has. */
export function GiveUpContact({ store, order }: GiveUpContactProps) {
  const hasWhatsapp = useContext(WhatsappNumber) !== null;
  const subject = encodeURIComponent(order ? `Desistência do pedido ${order}` : "Desistência da compra");
  const email = store?.email && (
    <>
      escreva para <a href={`mailto:${store.email}?subject=${subject}`}>{store.email}</a>
    </>
  );
  const whatsapp = hasWhatsapp && (
    <>
      fale com a gente no <WhatsappButton message={giveUpQuestion(order)}>WhatsApp</WhatsappButton>
    </>
  );
  if (!email && !whatsapp) return "fale com a gente";
  return (
    <>
      {email}
      {email && whatsapp && " ou "}
      {whatsapp}
    </>
  );
}
