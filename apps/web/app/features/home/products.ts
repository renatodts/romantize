export interface NatalCandle {
  name: string;
  scent: string;
  size: string;
  price: string;
  photo: { src: string; alt: string; width: number; height: number };
}

export interface RitualSize {
  label: string;
  price: string;
  photo: string;
}

export interface Ritual {
  name: string;
  scent: string;
  mood: string;
  /** Describes the photo shown first, the 170 g one. */
  alt: string;
  sizes: { small: RitualSize; large: RitualSize };
}

export const natalCandles: NatalCandle[] = [
  {
    name: "Grande Alegria",
    scent: "Laranja e canela",
    size: "150 g",
    price: "R$ 70",
    photo: {
      src: "/assets/natal-grande-alegria.webp",
      alt: "Vela Grande Alegria, laranja e canela, 150 g, em vidro com tampa dourada.",
      width: 676,
      height: 720,
    },
  },
  {
    name: "Tesouros",
    scent: "Cedro e mirra",
    size: "150 g",
    price: "R$ 70",
    photo: {
      src: "/assets/natal-tesouros.webp",
      alt: "Vela Tesouros, cedro e mirra, 150 g, em vidro com tampa dourada.",
      width: 677,
      height: 720,
    },
  },
  {
    name: "Belém",
    scent: "Vinho tinto",
    size: "150 g",
    price: "R$ 70",
    photo: {
      src: "/assets/natal-belem.webp",
      alt: "Vela Belém, vinho tinto, 150 g, em vidro com tampa dourada.",
      width: 676,
      height: 720,
    },
  },
];

function ritualSizes(photo: string): Ritual["sizes"] {
  return {
    small: { label: "100 g", price: "R$ 50", photo: `/assets/${photo}-100.jpg` },
    large: { label: "170 g", price: "R$ 65", photo: `/assets/${photo}-170.jpg` },
  };
}

export const rituals: Ritual[] = [
  {
    name: "Doce Entardecer",
    scent: "Cereja & Avelã",
    mood: "Aconchego, recompensa, fim de tarde",
    alt: "Vela Doce Entardecer de 170 g, acesa, com rótulo terracota.",
    sizes: ritualSizes("doce"),
  },
  {
    name: "Calma",
    scent: "Lavanda Francesa",
    mood: "Descanso, desacelerar, noite",
    alt: "Vela Calma de 170 g, com rótulo lavanda, sobre uma bandeja de madeira.",
    sizes: ritualSizes("calma"),
  },
  {
    name: "Clara Manhã",
    scent: "Chá Branco",
    mood: "Leveza, recomeço, frescor",
    alt: "Vela Clara Manhã de 170 g, com rótulo verde, sobre madeira.",
    sizes: ritualSizes("clara"),
  },
];
