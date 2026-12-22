import { formatPhone, type TeamContact, type TeamContacts } from "@romantize/core";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { api } from "./api";
import { contactQuery } from "./new-sale-words";
import { TextField } from "./text-field";
import { cn } from "./ui/cn";

type ContactFieldProps = Omit<React.ComponentProps<typeof TextField>, "className"> & {
  field: "name" | "whatsapp";
  onChoose: (contact: TeamContact) => void;
  className?: string;
};

const most = 5;

/** A field that offers the contacts that the store already knows, while somebody types. */
export function ContactField({ field, onChoose, className, value, onValue, onBlur, readOnly, ...input }: ContactFieldProps) {
  const list = useId();
  const [found, setFound] = useState<TeamContact[]>([]);
  const [at, setAt] = useState(-1);
  /** What is being looked for. Only typing asks, and not what a choice filled in. */
  const [query, setQuery] = useState<string | null>(null);
  const latest = useRef<string | null>(null);

  useEffect(() => {
    latest.current = query;
    setAt(-1);
    if (!query) return setFound([]);
    const timer = setTimeout(async () => {
      // Without an answer the person types the rest.
      const answer = await api.get<TeamContacts>(`/admin/contacts?${new URLSearchParams({ q: query })}`).catch(() => null);
      if (latest.current === query) setFound(answer?.contacts.slice(0, most) ?? []);
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const choose = (contact: TeamContact) => {
    setQuery(null);
    onChoose(contact);
  };

  function onKeyDown(event: KeyboardEvent) {
    if (found.length === 0) return;
    const chosen = found[at];
    if (event.key === "ArrowDown") setAt((at + 1) % found.length);
    else if (event.key === "ArrowUp") setAt((at <= 0 ? found.length : at) - 1);
    else if (event.key === "Enter" && chosen) choose(chosen);
    else if (event.key === "Escape") setQuery(null);
    else return;
    event.preventDefault();
    // Escape closes the list, and not the form around it.
    event.stopPropagation();
  }

  const isOpen = found.length > 0;
  return (
    <div className={cn("relative", className)}>
      <TextField
        {...input}
        value={value}
        readOnly={readOnly}
        role="combobox"
        aria-expanded={isOpen}
        aria-controls={list}
        aria-autocomplete="list"
        aria-activedescendant={at >= 0 ? `${list}-${at}` : undefined}
        onValue={(text) => {
          onValue(text);
          setQuery(contactQuery(field, text));
        }}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          setQuery(null);
          onBlur?.(event);
        }}
      />
      <div
        id={list}
        role="listbox"
        aria-label="Contatos conhecidos"
        hidden={!isOpen}
        className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-lg border bg-card shadow-lg"
      >
        {found.map((contact, index) => (
          <div
            key={contact.id}
            id={`${list}-${index}`}
            role="option"
            tabIndex={-1}
            aria-selected={index === at}
            // Before the field is left, which would close the list.
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(contact)}
            onKeyDown={() => undefined}
            className={cn("cursor-pointer border-t px-3 py-2.5 text-sm first:border-t-0 hover:bg-accent lg:py-2", index === at && "bg-accent")}
          >
            <span className="block break-words">{contact.name || "Sem nome"}</span>
            <span className="block text-[13px] break-all text-muted-foreground">
              {[contact.whatsapp && formatPhone(contact.whatsapp), contact.email].filter(Boolean).join(" · ")}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
