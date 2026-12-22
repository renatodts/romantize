import type { ReactNode } from "react";
import type { SiteCatalog } from "../site/catalog-reader";
import { SitePage } from "../site/site-page";

// Only what romantize.com already said. The brand's own history waits for the owner: docs/dev/copy-todo.md.
const moments = ["Com o café da manhã", "No banho ao fim do dia", "Durante a leitura", "Antes de dormir"];

export function StoryPage({ site }: { site: SiteCatalog }) {
  return (
    <SitePage site={site}>
      <StoryBlock photo="placeholders/historia-abertura" first>
        <h1>Nossa história</h1>
        <p className="story-lead">Não vendemos velas. Criamos pausas.</p>
        <p>
          Cada vela Romantize é um convite para desacelerar, um ritual para transformar o cotidiano em algo especial.
        </p>
      </StoryBlock>
      <StoryBlock photo="brand/historia-feitio">
        <h2>Feita com intenção</h2>
        <p>
          Nossas velas são feitas à mão, com cera 100% vegetal de coco e soja e essências premium. Trazem aconchego,
          intenção e beleza para os pequenos momentos da sua rotina.
        </p>
      </StoryBlock>
      <StoryBlock photo="placeholders/historia-florianopolis">
        <h2>De Florianópolis para todo o Brasil</h2>
        <p>É em Florianópolis que fazemos cada vela. De lá, enviamos para todo o Brasil.</p>
      </StoryBlock>
      <section className="moments" aria-labelledby="moments">
        <h2 id="moments">Quando acender?</h2>
        <ul>
          {moments.map((moment) => (
            <li key={moment}>{moment}</li>
          ))}
        </ul>
        <a className="button" href="/velas">
          Ver todas as velas
        </a>
      </section>
    </SitePage>
  );
}

function StoryBlock({ photo, first, children }: { photo: string; first?: boolean; children: ReactNode }) {
  return (
    <section className="story">
      <img
        src={`/assets/${photo}.jpg`}
        alt=""
        width="1080"
        height="1350"
        loading={first ? "eager" : "lazy"}
      />
      <div className="story-text">{children}</div>
    </section>
  );
}
