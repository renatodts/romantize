import { PAUSE, type Reading } from "../reading";

export const tesouros: Reading = {
  slug: "tesouros",
  name: "Tesouros",
  description:
    "Leitura para acompanhar a vela Tesouros, da coleção de Natal 2026. Aroma de cedro e mirra.",
  themeColor: "#6a7d52",
  epigraph: {
    text: "Abrindo os seus tesouros, ofertaram-lhe dádivas.",
    source: "Mateus 2, 11",
  },
  meditation: [
    "Diante do Rei, o que oferecer?",
    "Àquele que tem tudo e todos em suas mãos, o que eu poderia entregar que Ele ainda não o tenha?",
    "Será que existe apenas um centímetro quadrado no mundo do qual Ele não seja dono?",
    "O Deus alto e sublime. O Deus encarnado. O Criador de todas as coisas que se fez criatura.",
    "O Senhor, diante de quem todo homem há de se render, agora repousa em uma manjedoura, completamente dependente de uma criatura: sua mãe, Maria.",
    "Emanuel, Deus conosco.",
    "O Eterno se veste de finitude. O Grande Eu Sou pede colo. O Caminho aprende a andar. A sabedoria de Deus aprende a falar. A face do Deus invisível agora é vista e tocada. Olhos de ternura, de misericórdia, de amor e de Graça passam sobre a humanidade.",
    "Diante dele, os magos se prostram. Abrem seus tesouros e oferecem ouro, incenso e mirra. Não chegam de mãos vazias, mas também não oferecem algo que possa somar à grandeza do menino diante deles. Seus presentes são uma singela resposta àquele que já é digno de toda honra e glória.",
    "O ouro diante do Rei. O incenso diante daquele que é digno de adoração. A mirra diante daquele que veio derramar sua própria vida em favor de muitos.",
    PAUSE,
    "Mas o que oferecer ao Deus que não precisa de nada? Talvez a ótica mude quando percebemos que não há nada que seja valioso o suficiente para entregar ao Rei, mas que tudo que podemos fazer é reconhecer que Ele é nossa Pérola de grande valor, nosso maior tesouro.",
    "Aquele que é o bem mais precioso nos convida a abandonar a ilusão de possuir riquezas e bens maiores do que Ele mesmo em nosso meio. Sua Presença é o sentido da vida e o desejo mais profundo do coração humano. Tudo que temos e precisamos é Cristo, o mesmo que encarnou e habitou entre os homens.",
    "Hoje, diante do Rei, não precisamos apresentar uma versão impressionante de nós mesmos. Podemos simplesmente nos achegar com ousadia e confiança. Com nossas mãos abertas, nossos tesouros, nossas limitações e tudo aquilo que ainda tentamos guardar para nós.",
    "Chegar já é o começo do presente.",
  ],
  aroma: "Cedro & Mirra",
  notes: [
    {
      label: "Notas de saída",
      text: "Notas cítricas, mirra",
      drawing: (
        <>
          <path fill="currentColor" d="M24 26c5 8 8 12 8 18a8 8 0 0 1-16 0c0-6 3-10 8-18z" />
          <path fill="currentColor" d="M42 14c6 10 10 16 10 24a10 10 0 0 1-20 0c0-8 4-14 10-24z" />
          <path fill="currentColor" d="M30 42c3.2 5 5 8 5 11a5 5 0 0 1-10 0c0-3 1.8-6 5-11z" />
        </>
      ),
    },
    {
      label: "Notas de corpo",
      text: "Incenso",
      drawing: (
        <>
          <path d="M22 46h20l-3 8H25z" fill="currentColor" />
          <path d="M28 44c2-10 0-16 6-24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M36 44c3-8 8-12 5-22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M18 54h28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </>
      ),
    },
    {
      label: "Notas de fundo",
      text: "Âmbar, cedro",
      drawing: (
        <>
          <path d="M32 54V14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M32 20c-10 5-16 6-20 3M32 28c10 5 16 6 20 3M32 36c-10 5-16 6-20 3M32 44c10 5 16 6 20 3" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ),
    },
  ],
  motifs: [
    { file: "gifts.svg", width: 63, height: 101 },
    { file: "star.svg", width: 15, height: 18 },
    { file: "garland.svg", width: 69, height: 39 },
    { file: "bow.svg", width: 19, height: 18 },
    { file: "ribbon.svg", width: 48, height: 25 },
    { file: "bauble.svg", width: 9, height: 9 },
    { file: "star.svg", width: 15, height: 18 },
    { file: "bow.svg", width: 19, height: 18 },
  ],
};
