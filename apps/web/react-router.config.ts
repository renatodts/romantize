import type { Config } from "@react-router/dev/config";
import { candleSlugs } from "@romantize/core";

export default {
  ssr: true,
  prerender: ["/", ...candleSlugs.map((slug) => `/natal-2026/${slug}/`)],
} satisfies Config;
