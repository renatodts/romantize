import type { ReactNode } from "react";
import { hasStore, type SiteCatalog } from "../site/catalog-reader";
import { GiveUpContact } from "../site/give-up-contact";
import { helpLinks, policyLinks } from "../site/help-links";
import { SitePage } from "../site/site-page";
import { ContactLink } from "./contact-link";

interface Question {
  question: string;
  answer: ReactNode;
}

const subjectsFor = (store: SiteCatalog["store"], selling: boolean, pickup: boolean, cards: boolean, accounts: boolean): { title: string; questions: Question[] }[] => [
  {
    title: "Pedidos",
    questions: [
      {
        question: "Como faço um pedido?",
        answer: selling
          ? "Escolha a vela e o tamanho e use o botão “Adicionar”. A sacola guarda o que você escolheu, de uma ou de várias velas, e dela você finaliza a compra. Se preferir, peça pelo WhatsApp."
          : "Escolha a vela e o tamanho e use o botão “Pedir no WhatsApp”. A mensagem já vai escrita, e combinamos o resto na conversa.",
      },
      {
        question: "Como eu pago?",
        answer: selling
          ? `No site, por Pix${cards ? " ou com cartão, de uma vez ou parcelado. O total com os juros do parcelamento, quando houver, aparece antes de você pagar" : ""}. Pelo WhatsApp, combinamos com você na conversa.`
          : "Combinamos a forma de pagamento com você na conversa pelo WhatsApp.",
      },
      ...(hasStore({ store })
        ? [
            {
              question: "Posso cancelar?",
              answer: (
                <>
                  Sim. Antes de pagar, use “Cancelar pedido” na página do pedido, e nada é cobrado. Depois de pagar,
                  peça o cancelamento na mesma página, <GiveUpContact store={store} />. Você pode desistir até 7 dias depois de receber, e devolvemos todo o
                  valor pelo mesmo meio do pagamento.
                </>
              ),
            },
            {
              question: "Onde está o meu pedido?",
              answer:
                "A página do pedido mostra se ele está em preparo, a caminho ou entregue, e o código de rastreio quando houver. Também avisamos por email quando ele sai e quando chega.",
            },
          ]
        : []),
      ...(accounts
        ? [
            {
              question: "Preciso criar uma conta?",
              answer: (
                <>
                  Não. Com uma <a href="/conta">conta</a>, os seus pedidos ficam em um só lugar e os seus endereços já vêm
                  preenchidos. Para ver nela também as compras feitas antes, confirme o seu email pelo link que mandamos.
                </>
              ),
            },
            {
              question: "Esqueci a senha. E agora?",
              answer: (
                <>
                  Peça um link em <a href="/conta/recuperar">Esqueci a senha</a>. Ele chega no email da conta e vale por 1
                  hora.
                </>
              ),
            },
          ]
        : []),
    ],
  },
  {
    title: "Envio",
    questions: [
      { question: "Vocês entregam na minha cidade?", answer: "Sim. Enviamos para todo o Brasil." },
      {
        question: "Quanto custa o frete e quanto tempo demora?",
        answer: selling
          ? "Depende do seu endereço. Na sacola, digite o CEP para ver o valor e o prazo antes de comprar."
          : "Depende do seu endereço. Mande o seu CEP pelo WhatsApp, e informamos o valor e o prazo.",
      },
      ...(pickup
        ? [
            {
              question: "Posso retirar em Florianópolis?",
              answer:
                "Sim, sem frete. Escolha a retirada ao finalizar a compra. Depois do pagamento, combinamos o lugar e o horário pelo WhatsApp.",
            },
          ]
        : []),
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
        {subjectsFor(site.store, site.store?.selling ?? false, site.store?.pickupDays != null, site.store?.cards != null, site.store?.accounts ?? false).map(({ title, questions }) => (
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
