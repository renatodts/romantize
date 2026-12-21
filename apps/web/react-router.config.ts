import type { Config } from "@react-router/dev/config";
import { candleSlugs } from "@romantize/core";

export default {
  ssr: true,
  // The home reads its products from the API on each visit, so it is not here.
  prerender: candleSlugs.map((slug) => `/natal-2026/${slug}/`),
} satisfies Config;
