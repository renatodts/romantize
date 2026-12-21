import type { CatalogProduct } from "@romantize/core";

const words = ["", "Uma", "Duas", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove", "Dez"];

/** `Três fragrâncias, em 100 g e 170 g.`, from what the shelf really has. */
export function shelfSummary(products: CatalogProduct[], container = "") {
  const count = products.length;
  const sizes = [...new Set(products.flatMap((product) => product.sizes.map((size) => size.label)))];
  const list = new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(sizes);
  return `${words[count] ?? count} ${count === 1 ? "fragrância" : "fragrâncias"}, em ${container}${list}.`;
}

export function orderHint(products: CatalogProduct[]) {
  const choice = products.some((product) => product.sizes.length > 1);
  return choice ? "Escolha o tamanho e peça pelo WhatsApp." : "Peça pelo WhatsApp.";
}
