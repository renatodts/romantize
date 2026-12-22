/** The way to a sale in the API, with the key that comes after the `#` of its link. */
export const saleAt = (id: string) => ({
  path: `/sales/${encodeURIComponent(id)}`,
  headers: { "x-sale-key": window.location.hash.slice(1) },
});
