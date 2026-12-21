import { PAUSE, type Reading } from "../reading";

export const grandeAlegria: Reading = {
  slug: "grande-alegria",
  name: "Grande Alegria",
  description:
    "Leitura para acompanhar a vela Grande Alegria, da coleção de Natal 2026. Aroma de laranja e canela.",
  themeColor: "#f7f3ec",
  epigraph: {
    text: "Eu vos anuncio uma grande alegria.",
    source: "Lucas 2, 10",
  },
  meditation: [
    "Um menino nos foi dado.",
    "Um simples choro de bebê que anunciava a Esperança invadindo a Terra: Deus habitando com os homens, assim como no Éden.",
    "Grande Alegria invade o coração, afinal, teríamos paz com Deus. Seria possível um simples menino reconciliar e redimir toda a criação?",
    "Desde o princípio havia um desejo no coração do Pai: comunhão plena com seus filhos. O pecado entra, mancha a história, rompe o relacionamento. Entretanto, Graças a Deus por Jesus Cristo, que tece com seu sangue vertido no madeiro o caminho de volta.",
    "Grande alegria nos é anunciada, o sangue de Cristo fala mais alto que o peso do pecado. “Está consumado” nos faz amigos de Deus e nosso maior problema é resolvido.",
    "A grande alegria do Natal não é a ausência de momentos difíceis, de perdas ou incertezas, mas a certeza de que não estamos sozinhos neles. Deus não amou o mundo de maneira distante, Ele veio ao seu encontro. Entrou na história e se fez presente entre nós.",
    "Emanuel, Deus conosco!",
    "O nascimento do Salvador ecoa até nossos dias, trazendo grande alegria, júbilo e a Esperança de que o choro pode durar uma noite, mas o Amanhecer do Glorioso dia logo vem. Tudo se fará novo.",
    "Podemos olhar com Esperança para o passado, para o presente e, especialmente, para o futuro. O pecado não tem mais poder, temos vida em abundância por meio do menino Jesus.",
    PAUSE,
    "Talvez hoje você precise parar e ouvir novamente a boa nova: Cristo veio! Que a alegria encontre espaço em meio à sua rotina. Que haja consciência da Presença de Jesus. Que acima de todas as notícias que cercam os seus dias, você se lembre que a maior notícia já foi anunciada: Emanuel, Deus conosco, que grande alegria!",
  ],
  aroma: "Laranja & Canela",
  notes: [
    {
      label: "Notas de saída",
      text: "Limão, Bergamota, Laranja",
      drawing: (
        <>
          <circle cx="30" cy="36" r="15" fill="currentColor" />
          <path fill="currentColor" d="M32 20c3-9 14-12 20-7-7 3-13 4-16 10-1-1-3-2-4-3z" />
          <path d="M40 14c7-1 12 4 10 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      ),
    },
    {
      label: "Notas de corpo",
      text: "Eucalipto, Rosa, Gengibre, Canela",
      drawing: (
        <>
          <rect x="6" y="28" width="52" height="9" rx="4.5" fill="currentColor" transform="rotate(-32 32 32)" />
          <rect x="6" y="28" width="52" height="9" rx="4.5" fill="currentColor" opacity=".72" transform="rotate(32 32 32)" />
        </>
      ),
    },
    {
      label: "Notas de fundo",
      text: "Cravo",
      drawing: (
        <>
          <path d="M24 18c-5-7-2-12 3-9M40 18c5-7 2-12-3-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="32" cy="24" r="8" fill="currentColor" />
          <rect x="28.5" y="30" width="7" height="22" rx="3.5" fill="currentColor" />
        </>
      ),
    },
  ],
  motifs: [
    { file: "bells.svg", width: 68, height: 66 },
    { file: "star.svg", width: 19, height: 18 },
    { file: "sprig.svg", width: 49, height: 61 },
    { file: "leaf.svg", width: 29, height: 31 },
    { file: "holly.svg", width: 20, height: 32 },
    { file: "bell.svg", width: 41, height: 52 },
    { file: "berry.svg", width: 14, height: 15 },
    { file: "star.svg", width: 19, height: 18 },
  ],
};
