import type { ReactNode } from "react";
import type { SiteCatalog } from "../site/catalog-reader";
import { helpLinks, policyLinks } from "../site/help-links";
import { SitePage } from "../site/site-page";
import { ContactLink } from "./contact-link";

interface Question {
  question: string;
  answer: ReactNode;
}

const subjectsFor = (selling: boolean): { title: string; questions: Question[] }[] => [
  {
    title: "Pedidos",
    questions: [
      {
        question: "Como faço um pedido?",
        answer: selling
          ? "Escolha a vela e o tamanho e use o botão “Comprar”. Se preferir, peça pelo WhatsApp."
          : "Escolha a vela e o tamanho e use o botão “Pedir no WhatsApp”. A mensagem já vai escrita, e combinamos o resto na conversa.",
      },
      {
        question: "Como eu pago?",
        answer: selling
          ? "No site, por Pix: o código aparece ao fechar o pedido, e a página avisa quando o pagamento chega. Pelo WhatsApp, combinamos com você na conversa."
          : "Combinamos a forma de pagamento com você na conversa pelo WhatsApp.",
      },
    ],
  },
  {
    title: "Envio",
    questions: [
      { question: "Vocês entregam na minha cidade?", answer: "Sim. Enviamos para todo o Brasil." },
      {
        question: "Quanto custa o frete e quanto tempo demora?",
        answer: selling
          ? "Depende do seu endereço. Na compra, digite o CEP para ver o valor e o prazo antes de pagar."
          : "Depende do seu endereço. Mande o seu CEP pelo WhatsApp, e informamos o valor e o prazo.",
      },
      {
        question: "Posso trocar ou devolver?",
        answer: (
          <>
            Veja como funciona em <a href="/envio-e-trocas">Envio e trocas</a>.
          </>
        ),
      },
      {
        question: "Minha vela chegou com problema. E agora?",
        answer: "Mande uma foto pelo WhatsApp e conte o que aconteceu, para resolvermos com você.",
      },
    ],
  },
  {
    title: "Velas",
    questions: [
      {
        question: "De que são feitas?",
        answer: "De cera 100% vegetal, de coco e soja, com essências premium. Cada uma é feita à mão em Florianópolis.",
      },
      {
        question: "Quanto tempo dura uma vela?",
        answer: (
          <>
            De 30 a 40 horas de queima. Os cuidados de <a href="/como-acender">Como acender</a> ajudam a vela a durar
            mais.
          </>
        ),
      },
      {
        question: "Por que a cera derreteu só no meio?",
        answer:
          "Isso acontece quando a vela é apagada cedo demais. Na próxima vez, deixe a cera derreter até a borda do copo.",
      },
    ],
  },
];

const pages = [...helpLinks, ...policyLinks].filter(({ href }) => href !== "/ajuda");

export function HelpPage({ site }: { site: SiteCatalog }) {
  return (
    <SitePage site={site}>
      <div className="help">
        <header className="help-head">
          <h1>Ajuda</h1>
        </header>
        <nav className="help-pages" aria-label="Páginas de ajuda">
          {pages.map(({ href, name }) => (
            <a key={href} href={href}>
              {name}
            </a>
          ))}
        </nav>
        {subjectsFor(site.store?.selling ?? false).map(({ title, questions }) => (
          <section key={title}>
            <h2>{title}</h2>
            {questions.map(({ question, answer }) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </section>
        ))}
        <section className="help-contact">
          <h2>Não achou a resposta?</h2>
          <p>Fale com a gente.</p>
          <ContactLink className="button" />
        </section>
      </div>
    </SitePage>
  );
}
