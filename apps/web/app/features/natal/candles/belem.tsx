import { PAUSE, type Reading } from "../reading";

export const belem: Reading = {
  slug: "belem",
  name: "Belém",
  description:
    "Leitura para acompanhar a vela Belém, da coleção de Natal 2026. Aroma de vinho tinto.",
  themeColor: "#a84538",
  epigraph: {
    text: "E tu, Belém, de modo nenhum és a menor.",
    source: "Mateus 2, 6",
  },
  meditation: [
    "Existem tantos lugares em que um rei poderia nascer.",
    "Palácios, castelos, cidades importantes. Todavia, o Rei decide caber em uma manjedoura, em um estábulo.",
    "Belém, uma pequena cidade capaz de carregar o grande Deus. Essa cidade não era a capital, pelo contrário, quase esquecida aos olhos humanos da época, mas lembrada até hoje por receber o Salvador.",
    "O Deus infinito escolheu a pequenez. A Glória se revelou na simplicidade. O céu tocou a terra no lugar improvável.",
    "Emanuel, Deus conosco!",
    "Talvez esperemos encontrar Deus nos lugares altos, nos momentos impactantes, e em dias extraordinários, apenas. Entretanto, a beleza do evangelho é ver a Graça invadindo os dias mais comuns. É contemplar Deus no sol que nasce todos os dias, na chuva que cai suave em nosso rosto, na brisa que sopra, na pia cheia de louça, na rotina corrida. Deus está lá.",
    PAUSE,
    "E na sua casa, há espaço para Deus?",
    "Que nossas casas sejam Betânias, que hospedam a Presença. Que nossas mesas sejam repletas do compartilhar da multiforme Graça expressa no Corpo de Cristo. Que nossos olhos sejam fascinados pela beleza que cerca nossos dias. Que possamos provar e ver que Bondade e Fidelidade nos perseguem, dia após dia.",
    "Que nossas rotinas sejam atravessadas pela consciência de que perto está o Senhor.",
    "Não precisamos construir palácios para recebê-lo. Basta apenas abrir um espaço para aquele que sempre vem ao nosso encontro.",
    "Que Belém nos ensine a reconhecer a grandeza de Deus, mesmo em lugares pequenos e improváveis. Que nossos lares, e até mesmo nossos corações, sejam lugares que percebem, honram e amam a Presença.",
    "O Deus que escolheu Belém é o mesmo que te chama hoje para perto. Deus conosco, sempre perto, Emanuel!",
  ],
  aroma: "Vinho tinto",
  notes: [
    {
      label: "Notas de saída",
      text: "Vinho, Canela, Notas Lactônicas",
      drawing: (
        <>
          <g fill="currentColor">
            <circle cx="32" cy="42" r="7" />
            <circle cx="23" cy="35" r="6.2" />
            <circle cx="41" cy="35" r="6.2" />
            <circle cx="27" cy="26" r="5.6" />
            <circle cx="37" cy="25" r="5.6" />
            <circle cx="32" cy="17" r="4.6" />
          </g>
          <path d="M33 12c8-7 16-5 16 0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path fill="currentColor" d="M36 13c6-2 12 2 10 7-5 0-9-2-10-7z" />
        </>
      ),
    },
    {
      label: "Notas de corpo",
      text: "Cravo, Ameixa, Morango",
      drawing: (
        <>
          <ellipse cx="32" cy="38" rx="14" ry="16" fill="currentColor" />
          <path fill="currentColor" d="M32 20c2-8 12-12 18-8-6 3-12 4-16 10-1-1-2-2-2-2z" />
          <path d="M32 22v8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity=".7" />
        </>
      ),
    },
    {
      label: "Notas de fundo",
      text: "Benjoim, Caramelo, Fava Tonka",
      drawing: (
        <>
          <path fill="currentColor" d="M32 8c12 16 18 24 18 34a18 18 0 0 1-36 0c0-10 6-18 18-34z" />
        </>
      ),
    },
  ],
  motifs: [
    { file: "stable.svg", width: 99, height: 95 },
    { file: "star.svg", width: 51, height: 62 },
    { file: "star-small.svg", width: 31, height: 37 },
    { file: "star.svg", width: 51, height: 62 },
    { file: "star-small.svg", width: 31, height: 37 },
    { file: "star.svg", width: 51, height: 62 },
    { file: "star-small.svg", width: 31, height: 37 },
    { file: "star.svg", width: 51, height: 62 },
  ],
};
