import { tesouros } from "../features/natal/candles/tesouros";
import candleStyles from "../features/natal/candles/tesouros.css?url";
import { readingLinks, readingMeta } from "../features/natal/reading-head";
import { ReadingPage } from "../features/natal/reading-page";

export const meta = () => readingMeta(tesouros);
export const links = () => readingLinks(tesouros, candleStyles);

export default function Route() {
  return <ReadingPage reading={tesouros} />;
}
