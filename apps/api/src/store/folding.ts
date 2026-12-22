const accents = "ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ";
const plain = accents.normalize("NFD").replace(/\p{M}/gu, "");
/** A text to look for, as `foldedColumn` compares it: without accents, in lower case. */
export const foldText = (text: string) =>
  text.trim().replace(/\s+/g, " ").slice(0, 100).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const foldedColumn = (column: string) => `lower(translate(${column}, '${accents}', '${plain}'))`;
