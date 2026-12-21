import { Logo } from "../../components/logo";
import { SilentBoundary } from "../../components/silent-boundary";
import { SkipLink } from "../../components/skip-link";
import { ContactDialog } from "./contact-dialog";
import { Divider } from "./divider";
import { Meditation } from "./meditation";
import { MotifField } from "./motif-field";
import { type Reading, readingAsset } from "./reading";
import { ScentNotes } from "./scent-notes";

const edition = "Coleção de Natal · 2026";

export function ReadingPage({ reading }: { reading: Reading }) {
  const { slug, name, epigraph } = reading;
  return (
    <>
      <SkipLink to="conteudo" />

      <div className="hero-ground" aria-hidden="true">
        <img src={readingAsset(slug, "hero.jpg")} alt="" width="720" height="1280" />
      </div>

      <MotifField slug={slug} motifs={reading.motifs} />

      <header className="mast">
        <Logo className="logo" src={readingAsset(slug, "logo.svg")} />
        <p className="edition">{edition}</p>
      </header>

      <main id="conteudo" tabIndex={-1}>
        <section className="hero" aria-labelledby="leitura-titulo">
          <div className="hero-copy">
            <p className="kicker">Devocional</p>
            <h1 id="leitura-titulo">{name}</h1>
            <p className="invite">Para ler com a vela acesa</p>
          </div>
          <p className="epigraph">
            {epigraph.text} <cite>{epigraph.source}</cite>
          </p>
        </section>

        <article className="reading">
          <Divider />
          <Meditation parts={reading.meditation} />
        </article>

        <Divider />

        <ScentNotes aroma={reading.aroma} notes={reading.notes} />
      </main>

      <footer className="colophon">
        <p className="brand">Romantize</p>
        <p className="edition">{edition}</p>
      </footer>

      <SilentBoundary>
        <ContactDialog slug={slug} />
      </SilentBoundary>
    </>
  );
}
