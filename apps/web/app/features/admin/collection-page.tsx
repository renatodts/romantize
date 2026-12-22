import { type CollectionForm, fragranceCount, type PanelCollection } from "@romantize/core";
import { useState } from "react";
import { BackToShowcase } from "./banner-page";
import { Page } from "./page";
import { PhotoField } from "./photo-field";
import { RecordForm } from "./record-form";
import { TextField } from "./text-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

const form = ({ version, name, text, homeWide, homeTall, pageWide, pageTall }: PanelCollection): CollectionForm => ({
  version,
  name,
  text,
  homeWideId: homeWide?.id ?? null,
  homeTallId: homeTall?.id ?? null,
  pageWideId: pageWide?.id ?? null,
  pageTallId: pageTall?.id ?? null,
});

export function CollectionPage({ collection }: { collection: PanelCollection }) {
  const [name, setName] = useState(collection.name);
  return (
    <Page title={name} description={`Endereço no site: /colecoes/${collection.slug}`} action={<BackToShowcase />}>
      <RecordForm
        path={`/admin/collections/${collection.id}`}
        record={collection}
        form={form}
        onSaved={(saved) => setName(saved.name)}
      >
        {({ draft, change, problem }) => (
          <>
            <Card>
              <CardContent className="grid gap-5 md:grid-cols-2">
                <TextField
                  label="Nome"
                  value={draft.name}
                  onValue={(value) => change({ name: value })}
                  problem={problem("name")}
                />
                <TextField
                  label="Frase depois do número de fragrâncias"
                  placeholder="para desacelerar"
                  hint={`Na página inicial: “${fragranceCount(draft.onSite || 1, draft.text)}”. O site conta sozinho.`}
                  value={draft.text}
                  onValue={(value) => change({ text: value })}
                  problem={problem("text")}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Foto na página inicial</h2>
                </CardTitle>
                <CardDescription>
                  O nome fica escrito sobre ela, então prefira um centro calmo e escuro. Se faltar uma das duas, o site usa a
                  outra cortada.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid items-start gap-6 sm:grid-cols-[2fr_1fr]">
                <PhotoField
                  banner
                  label="No computador"
                  hint="Deitada, 2400 × 1350"
                  frame="aspect-video"
                  photo={draft.homeWide}
                  problem={problem("homeWide")}
                  onPick={(photo) => change({ homeWide: photo })}
                  onRemove={() => change({ homeWide: null })}
                />
                <PhotoField
                  banner
                  label="No celular"
                  hint="Em pé, 1080 × 1920"
                  frame="aspect-[9/16] max-w-48"
                  photo={draft.homeTall}
                  problem={problem("homeTall")}
                  onPick={(photo) => change({ homeTall: photo })}
                  onRemove={() => change({ homeTall: null })}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Foto no topo da coleção</h2>
                </CardTitle>
                <CardDescription>Sem nenhuma, o site usa a da página inicial.</CardDescription>
              </CardHeader>
              <CardContent className="grid items-start gap-6 sm:grid-cols-[2fr_1fr]">
                <PhotoField
                  banner
                  label="Topo no computador"
                  hint="Bem deitada, 2400 × 1000"
                  frame="aspect-[12/5]"
                  photo={draft.pageWide}
                  problem={problem("pageWide")}
                  onPick={(photo) => change({ pageWide: photo })}
                  onRemove={() => change({ pageWide: null })}
                />
                <PhotoField
                  banner
                  label="Topo no celular"
                  hint="Em pé, 1080 × 1350"
                  frame="aspect-[4/5] max-w-48"
                  photo={draft.pageTall}
                  problem={problem("pageTall")}
                  onPick={(photo) => change({ pageTall: photo })}
                  onRemove={() => change({ pageTall: null })}
                />
              </CardContent>
            </Card>
          </>
        )}
      </RecordForm>
    </Page>
  );
}
