import { grandeAlegria } from "../features/natal/candles/grande-alegria";
import candleStyles from "../features/natal/candles/grande-alegria.css?url";
import { readingLinks, readingMeta } from "../features/natal/reading-head";
import { ReadingPage } from "../features/natal/reading-page";

export const meta = () => readingMeta(grandeAlegria);
export const links = () => readingLinks(grandeAlegria, candleStyles);

export default function Route() {
  return <ReadingPage reading={grandeAlegria} />;
}
