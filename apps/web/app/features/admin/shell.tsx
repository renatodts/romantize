import { Building2, ExternalLink, Flame, House, Images, LogOut, MessageCircle, Package, Plug, ReceiptText, Truck } from "lucide-react";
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
import { toast } from "sonner";
import { errorMessage } from "./words";

const pages = [
  { to: "/admin", label: "Início", icon: House },
  { to: "/admin/pedidos", label: "Pedidos", icon: ReceiptText },
  { to: "/admin/vendas", label: "Vendas do WhatsApp", icon: MessageCircle },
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
  return (
    <SidebarProvider>
      <PanelMenu member={member} />
      <SidebarInset className="min-w-0">
        <div className="flex h-14 items-center gap-2 border-b px-4 md:hidden">
          <SidebarTrigger aria-label="Abrir o menu" />
          <span className="font-medium">Romantize</span>
        </div>
        <div aria-busy={loading} className={loading ? "opacity-60 transition-opacity delay-150" : undefined}>
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

function PanelMenu({ member }: { member: ShellProps["member"] }) {
  const { pathname } = useLocation();
  const { setOpenMobile } = useSidebar();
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
    <Sidebar>
      <SidebarHeader className="px-4 pt-5">
        <img src="/assets/logo.svg" alt="Romantize" className="h-12 w-fit" />
        <p className="text-xs text-muted-foreground">Painel da equipe</p>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <nav aria-label="Painel">
            <SidebarMenu>
              {pages.map(({ to, label, icon: Icon }) => {
                const active = to === "/admin" ? pathname.replace(/\/$/, "") === to : pathname.startsWith(to);
                return (
                  <SidebarMenuItem key={to}>
                    <SidebarMenuButton asChild isActive={active} className="h-10">
                      <Link to={to} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                        <Icon /> <span>{label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-1 p-4">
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
