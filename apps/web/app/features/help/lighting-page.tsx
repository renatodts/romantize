import type { SiteCatalog } from "../site/catalog-reader";
import { SitePage } from "../site/site-page";

// General candle care, waiting for the owner's review: docs/dev/copy-todo.md.
const steps = [
  {
    photo: "acender-primeira-queima",
    title: "A primeira queima",
    text: "Deixe a cera derreter até a borda do copo antes de apagar. Assim a vela queima por igual nas próximas vezes.",
  },
  {
    photo: "acender-pavio",
    title: "O pavio",
    text: "Antes de acender de novo, com a vela fria, apare o pavio até cerca de meio centímetro. A chama fica mais firme e faz menos fumaça.",
  },
  {
    photo: "acender-apagar",
    title: "Na hora de apagar",
    text: "Use um abafador ou sopre de leve, e nunca jogue água. Espere a cera endurecer antes de mover a vela ou colocar a tampa.",
  },
  {
    photo: "acender-copo",
    title: "Quando a vela acabar",
    text: "Pare de acender quando restar cerca de um centímetro de cera. Com o copo frio, tire a sobra, lave com água morna e sabão e dê a ele um novo uso.",
  },
];

const cares = [
  "Use a vela em uma superfície firme e resistente ao calor.",
  "Mantenha longe de cortinas, papéis e correntes de ar.",
  "Mantenha longe de crianças e animais.",
  "Nunca deixe a chama acesa sem ninguém por perto, nem ao dormir.",
  "Não deixe acesa por mais de quatro horas seguidas.",
  "O copo esquenta: espere esfriar antes de pegar.",
];

export function LightingPage({ site }: { site: SiteCatalog }) {
  return (
    <SitePage site={site}>
      <div className="lighting">
        <header className="help-head">
          <h1>Como acender</h1>
          <p>Alguns cuidados simples para a sua vela durar mais e queimar com segurança.</p>
        </header>
        <ol className="steps">
          {steps.map(({ photo, title, text }, index) => (
            <li key={photo}>
              <img
                src={`/assets/placeholders/${photo}.jpg`}
                alt=""
                width="1080"
                height="1350"
                loading={index === 0 ? "eager" : "lazy"}
              />
              <h2>{title}</h2>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <section className="cares" aria-labelledby="cares">
          <h2 id="cares">Para sua segurança</h2>
          <ul>
            {cares.map((care) => (
              <li key={care}>{care}</li>
            ))}
          </ul>
          <a className="text-link" href="/ajuda">
            Mais dúvidas
          </a>
        </section>
      </div>
    </SitePage>
  );
}
