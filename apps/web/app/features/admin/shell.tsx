import { Building2, ExternalLink, Flame, House, Images, LogOut, Package, Plug, ReceiptText, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation, useNavigate, useNavigation } from "react-router";
import { api } from "./api";
import { Button } from "./ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "./ui/sidebar";
import { cn } from "./ui/cn";
import { WaitingProvider, useWaiting } from "./waiting";
import { toast } from "sonner";
import { errorMessage } from "./words";

const pages = [
  { to: "/admin", label: "Início", icon: House },
  { to: "/admin/pedidos", label: "Pedidos", icon: ReceiptText },
  { to: "/admin/produtos", label: "Produtos", icon: Flame },
  { to: "/admin/vitrine", label: "Coleções e banners", icon: Images },
  { to: "/admin/estoque", label: "Estoque", icon: Package },
  { to: "/admin/envio", label: "Envio", icon: Truck },
  { to: "/admin/empresa", label: "Empresa", icon: Building2 },
  { to: "/admin/integracao", label: "Integração", icon: Plug },
];

interface ShellProps {
  member: { name: string; email: string };
  children: ReactNode;
}

export function Shell({ member, children }: ShellProps) {
  const loading = useNavigation().state !== "idle";
  const { pathname } = useLocation();
  // The columns need the room. Its own header has the button of the menu.
  const isBoard = pathname.startsWith("/admin/pedidos");
  return (
    <WaitingProvider>
    <SidebarProvider open={!isBoard} onOpenChange={() => {}} style={{ "--sidebar-width-icon": "3.75rem" } as React.CSSProperties}>
      <PanelMenu member={member} />
      <SidebarInset className="min-w-0">
        {!isBoard && (
          <div className="flex h-14 items-center gap-2 border-b px-4 md:hidden">
            <SidebarTrigger aria-label="Abrir o menu" />
            <span className="font-medium">Romantize</span>
          </div>
        )}
        <div aria-busy={loading} className={loading ? "opacity-60 transition-opacity delay-150" : undefined}>
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
    </WaitingProvider>
  );
}

function PanelMenu({ member }: { member: ShellProps["member"] }) {
  const { pathname } = useLocation();
  const { setOpenMobile, state, isMobile } = useSidebar();
  const { count } = useWaiting();
  const isNarrow = state === "collapsed" && !isMobile;
  const navigate = useNavigate();

  async function signOut() {
    try {
      await api.post("/auth/sign-out");
      await navigate("/admin/entrar");
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className={isNarrow ? "items-center px-1 pt-3.5" : "px-4 pt-5"}>
        <img src="/assets/logo.svg" alt="Romantize" className={isNarrow ? "h-9 w-fit" : "h-12 w-fit"} />
        {!isNarrow && <p className="text-xs text-muted-foreground">Painel da equipe</p>}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Painel">
            <SidebarMenu className={isNarrow ? "items-center gap-1.5" : undefined}>
              {pages.map(({ to, label, icon: Icon }) => {
                const active = to === "/admin" ? pathname.replace(/\/$/, "") === to : pathname.startsWith(to);
                return (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton asChild isActive={active} tooltip={label} className={isNarrow ? "relative justify-center overflow-visible group-data-[collapsible=icon]:size-10! p-0! [&>svg]:size-[18px]" : "h-10"}>
                      <Link to={to} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                        <Icon /> <span className={isNarrow ? "sr-only" : undefined}>{label}</span>
                        {to === "/admin/pedidos" && Boolean(count) && <WaitingBadge count={count ?? 0} isNarrow={isNarrow} />}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className={isNarrow ? "hidden" : "gap-1 p-4"}>
        <Button variant="ghost" size="sm" className="justify-start" asChild>
          <a href="/" target="_blank" rel="noreferrer">
            <ExternalLink /> Ver o site
          </a>
        </Button>
        <Button variant="ghost" size="sm" className="justify-start" onClick={signOut}>
          <LogOut /> Sair
        </Button>
        <p className="truncate px-3 pt-2 text-xs text-muted-foreground" title={member.email}>
          {member.name}
        </p>
      </SidebarFooter>
    </Sidebar>
  );
}

function WaitingBadge({ count, isNarrow }: { count: number; isNarrow: boolean }) {
  return (
    <span className={cn("rounded-full bg-destructive px-[5px] text-[11px] leading-4 font-semibold text-white", isNarrow ? "absolute top-0.5 right-0" : "ml-auto")}>
      {count}
      <span className="sr-only"> esperam por vocês</span>
    </span>
  );
}
