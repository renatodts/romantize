/** `Dia das Mães` as `dia-das-maes`, with a number at the end when that address is taken. */
export function freeSlug(name: string, taken: Set<string>, otherwise = "vela") {
  const base =
    name
      .normalize("NFD")
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/[\s-]+/g, "-") || otherwise;
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}
