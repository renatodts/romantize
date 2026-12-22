import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { cn } from "./ui/cn";
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "./ui/sheet";
import { useIsWide } from "./use-wide";

export interface MenuItem {
  key: string;
  icon: ReactNode;
  title: string;
  detail?: string;
  /** Shown, with why it cannot be used. */
  off?: boolean;
  danger?: boolean;
  /** What the button beside it does. */
  usual?: boolean;
  /** Where it leads, outside the panel. */
  href?: string;
  onSelect?: () => void;
}

interface MenuProps {
  /** What it is of, for whoever does not see the card behind it. */
  title: string;
  items: MenuItem[];
  children: ReactNode;
  align?: "start" | "end";
  /** How wide it is on a computer, when it follows something on the page. */
  width?: () => number | undefined;
}

const look = "flex min-h-[50px] w-full items-center gap-3 border-t py-2 text-left text-[15px] first:border-t-0 lg:min-h-0 lg:text-sm";

function Words({ item: { icon, title, detail, off, danger, usual } }: { item: MenuItem }) {
  return (
    <>
      <span className={cn("shrink-0 [&>svg]:size-[18px]", off && "text-muted-foreground", danger && "text-destructive")} aria-hidden="true">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block", off && "text-muted-foreground", danger && "font-semibold text-destructive")}>{title}</span>
        {detail && <span className="block text-[13.5px] break-words text-muted-foreground">{detail}</span>}
      </span>
      {usual && <Check className="size-[18px] shrink-0" aria-hidden="true" />}
    </>
  );
}

/** In a dialog, where it is as wide as what it follows. */
const roomy = "lg:min-h-[54px] lg:py-2.5";
/** The line between two ends before the edges, and what is under the pointer does not. */
const line = "-mx-3.5 w-auto border-t-0 px-3.5 before:absolute before:inset-x-3.5 before:top-0 before:border-t before:border-border first:before:hidden";

const outside = { target: "_blank", rel: "noreferrer" } as const;

/** A menu beside its button on a computer, and one that rises from the bottom on a phone. */
export function CardMenu({ title, items, children, align = "end", width }: MenuProps) {
  const isWide = useIsWide();
  const [open, setOpen] = useState(false);
  if (isWide) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent align={align} aria-label={title} className={cn("w-72", width && "shadow-xl")} style={{ width: width?.() }}>
          {items.map((item) =>
            item.href ? (
              <DropdownMenuItem key={item.key} asChild className={cn(look, line, width && roomy)}>
                <a href={item.href} {...outside}>
                  <Words item={item} />
                </a>
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem key={item.key} disabled={item.off} onSelect={item.onSelect} className={cn(look, line, width && roomy)}>
                <Words item={item} />
              </DropdownMenuItem>
            ),
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent side="bottom" showCloseButton={false} className="max-h-[85svh] gap-0 overflow-y-auto rounded-t-[20px] px-4 pt-2.5 pb-5">
        <span className="mx-auto mb-3 h-1 w-10 shrink-0 rounded-full bg-input" aria-hidden="true" />
        <SheetTitle className="pb-2.5 text-[17px]">{title}</SheetTitle>
        <SheetDescription className="sr-only">O que dá para fazer agora.</SheetDescription>
        <div className="border-t">
          {items.map((item) =>
            item.href ? (
              <a key={item.key} href={item.href} {...outside} className={look} onClick={() => setOpen(false)}>
                <Words item={item} />
              </a>
            ) : (
              <button
                key={item.key}
                type="button"
                disabled={item.off}
                className={look}
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
              >
                <Words item={item} />
              </button>
            ),
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
