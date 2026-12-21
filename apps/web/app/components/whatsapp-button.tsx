import type { ReactNode } from "react";
import { whatsappUrl } from "./whatsapp";

interface WhatsappButtonProps {
  message: string;
  small?: boolean;
  children: ReactNode;
}

export function WhatsappButton({ message, small, children }: WhatsappButtonProps) {
  return (
    <a className={small ? "cta cta-small" : "cta"} href={whatsappUrl(message)}>
      {children}
    </a>
  );
}
