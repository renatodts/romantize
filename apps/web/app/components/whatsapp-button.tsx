import { createContext, type ReactNode, useContext } from "react";
import { whatsappUrl } from "./whatsapp";

/** The store's number, digits only. Null while it is not known: the buttons are left out. */
export const WhatsappNumber = createContext<string | null>(null);

interface WhatsappButtonProps {
  message: string;
  small?: boolean;
  children: ReactNode;
}

export function WhatsappButton({ message, small, children }: WhatsappButtonProps) {
  const digits = useContext(WhatsappNumber);
  if (!digits) return null;
  return (
    <a className={small ? "cta cta-small" : "cta"} href={whatsappUrl(digits, message)}>
      {children}
    </a>
  );
}
