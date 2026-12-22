import type { BannerForm, PanelBanner } from "@romantize/core";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { Page } from "./page";
import { PhotoField } from "./photo-field";
import { RecordForm } from "./record-form";
import { TextField } from "./text-field";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

const form = ({ version, title, text, wide, tall }: PanelBanner): BannerForm => ({
  version,
  title,
  text,
  wideId: wide?.id ?? null,
  tallId: tall?.id ?? null,
});

export function BannerPage({ banner }: { banner: PanelBanner }) {
  const [title, setTitle] = useState(banner.title);
  return (
    <Page title={title} description="Uma das fotos grandes da página inicial." action={<BackToShowcase />}>
      <RecordForm
        path={`/admin/banners/${banner.place}`}
        record={banner}
        form={form}
        onSaved={(saved) => setTitle(saved.title)}
      >
        {({ draft, change, problem }) => (
          <>
            <Card>
              <CardContent className="grid gap-5 md:grid-cols-2">
                <TextField
                  label="Título"
                  value={draft.title}
                  onValue={(value) => change({ title: value })}
                  problem={problem("title")}
                />
                <TextField
                  label="Frase"
                  value={draft.text}
                  onValue={(value) => change({ text: value })}
                  problem={problem("text")}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Foto</h2>
                </CardTitle>
                <CardDescription>
                  O título fica escrito sobre ela, então prefira um centro calmo e escuro. Se faltar uma das duas, o site usa
                  a outra cortada.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid items-start gap-6 sm:grid-cols-[2fr_1fr]">
                <PhotoField
                  banner
                  label="No computador"
                  hint="Deitada, 2400 × 1350"
                  frame="aspect-video"
                  photo={draft.wide}
                  problem={problem("wide")}
                  onPick={(photo) => change({ wide: photo })}
                  onRemove={() => change({ wide: null })}
                />
                <PhotoField
                  banner
                  label="No celular"
                  hint="Em pé, 1080 × 1920"
                  frame="aspect-[9/16] max-w-48"
                  photo={draft.tall}
                  problem={problem("tall")}
                  onPick={(photo) => change({ tall: photo })}
                  onRemove={() => change({ tall: null })}
                />
              </CardContent>
            </Card>
          </>
        )}
      </RecordForm>
    </Page>
  );
}

export function BackToShowcase() {
  return (
    <Button variant="ghost" size="sm" asChild>
      <Link to="/admin/vitrine">
        <ArrowLeft /> Coleções e banners
      </Link>
    </Button>
  );
}
