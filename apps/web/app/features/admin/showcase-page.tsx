import { fragranceCount, type PanelBanner, type PanelCollection, type PanelPhoto } from "@romantize/core";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useNavigate, useRevalidator } from "react-router";
import { api } from "./api";
import { Page } from "./page";
import { isPlaceholder } from "./photo-field";
import { isConflict, SaveError, useSave } from "./save";
import { TextField } from "./text-field";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";

interface ShowcasePageProps {
  collections: PanelCollection[];
  banners: PanelBanner[];
}

/** The home's sections, in the order the site shows them. */
export function ShowcasePage({ collections, banners }: ShowcasePageProps) {
  const { revalidate } = useRevalidator();
  const { save, saving, error } = useSave();

  async function move(index: number, by: 1 | -1) {
    const expected = collections.map(({ id }) => id);
    const ids = [...expected];
    ids.splice(index + by, 0, ...ids.splice(index, 1));
    await save(async () => {
      try {
        await api.put("/admin/collections/order", { ids, expected });
      } catch (failure) {
        // The page then shows the current order, and the person decides again.
        if (isConflict(failure)) await revalidate();
        throw failure;
      }
      await revalidate();
    });
  }

  return (
    <Page
      title="Coleções e banners"
      description="As fotos grandes da página inicial e das coleções, na ordem em que o site mostra."
      action={<NewCollection />}
    >
      <section aria-labelledby="collections" className="flex flex-col gap-3">
        <h2 id="collections" className="font-medium">
          Coleções
        </h2>
        <SaveError error={error} />
        <ul className="flex flex-col gap-3">
          {collections.map((collection, index) => (
            <Row
              key={collection.id}
              to={`/admin/vitrine/colecoes/${collection.id}`}
              title={collection.name}
              photo={collection.homeWide ?? collection.homeTall}
              pending={[collection.homeWide, collection.homeTall, collection.pageWide, collection.pageTall]}
              actions={
                <>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={saving || index === 0}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp /> <span className="sr-only">Subir {collection.name}</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={saving || index === collections.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown /> <span className="sr-only">Descer {collection.name}</span>
                  </Button>
                </>
              }
            >
              {collection.onSite > 0
                ? fragranceCount(collection.onSite, collection.text)
                : "Fora do site, até ter uma vela publicada"}
            </Row>
          ))}
        </ul>
      </section>
      <section aria-labelledby="fixed" className="flex flex-col gap-3">
        <h2 id="fixed" className="font-medium">
          Fim da página inicial
        </h2>
        <ul className="flex flex-col gap-3">
          {banners.map((banner) => (
            <Row
              key={banner.place}
              to={`/admin/vitrine/banners/${banner.place}`}
              title={banner.title}
              photo={banner.wide ?? banner.tall}
              pending={[banner.wide, banner.tall]}
            >
              {banner.text}
            </Row>
          ))}
        </ul>
      </section>
    </Page>
  );
}

interface RowProps {
  to: string;
  title: string;
  photo: PanelPhoto | null;
  /** The photos that may still be placeholders. */
  pending: (PanelPhoto | null)[];
  actions?: ReactNode;
  children: ReactNode;
}

function Row({ to, title, photo, pending, actions, children }: RowProps) {
  return (
    <li>
      <Card className="relative flex-row items-center gap-4 p-3 transition-colors hover:bg-accent/40">
        <div className="aspect-video w-24 shrink-0 overflow-hidden rounded-md bg-muted sm:w-32">
          {photo && <img src={photo.src} alt="" className="size-full object-cover" />}
        </div>
        <div className="min-w-0 grow text-sm">
          <h3 className="font-medium break-words">
            <Link to={to} className="after:absolute after:inset-0">
              {title}
            </Link>
          </h3>
          <p className="text-muted-foreground">{children}</p>
          {pending.some(isPlaceholder) && (
            <Badge variant="secondary" className="mt-1">
              Foto provisória
            </Badge>
          )}
        </div>
        {/* Above the link that covers the card. */}
        <div className="relative flex shrink-0 flex-col sm:flex-row">{actions}</div>
      </Card>
    </li>
  );
}

function NewCollection() {
  const navigate = useNavigate();
  const { save, saving, error, problem } = useSave();
  const [name, setName] = useState("");

  async function create(event: FormEvent) {
    event.preventDefault();
    const collection = await save(() => api.post<PanelCollection>("/admin/collections", { name }));
    if (collection) await navigate(`/admin/vitrine/colecoes/${collection.id}`);
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button>
          <Plus /> Nova coleção
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={create} className="grid gap-5" noValidate>
          <DialogHeader>
            <DialogTitle>Nova coleção</DialogTitle>
            <DialogDescription>
              Ela aparece no site quando tiver uma vela publicada. O endereço é feito com este nome e não muda depois.
            </DialogDescription>
          </DialogHeader>
          <TextField label="Nome" value={name} onValue={setName} problem={problem("name")} autoComplete="off" />
          <SaveError error={error} />
          <DialogFooter>
            <Button type="submit" disabled={saving}>
              {saving ? "Criando…" : "Criar coleção"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
