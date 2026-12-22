import { whatsappUrl } from "@romantize/core";
import { createContext, type ReactNode, type Ref, useContext } from "react";

/** The store's number, digits only. Null while it is not known: the buttons are left out. */
export const WhatsappNumber = createContext<string | null>(null);

interface WhatsappButtonProps {
  message: string;
  className?: string;
  ref?: Ref<HTMLAnchorElement>;
  children: ReactNode;
}

export function WhatsappButton({ message, className, ref, children }: WhatsappButtonProps) {
  const digits = useContext(WhatsappNumber);
  if (!digits) return null;
  return (
    <a ref={ref} className={className} href={whatsappUrl(digits, message)}>
      {children}
    </a>
  );
}
