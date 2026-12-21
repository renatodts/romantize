import { belem } from "../features/natal/candles/belem";
import candleStyles from "../features/natal/candles/belem.css?url";
import { readingLinks, readingMeta } from "../features/natal/reading-head";
import { ReadingPage } from "../features/natal/reading-page";

export const meta = () => readingMeta(belem);
export const links = () => readingLinks(belem, candleStyles);

export default function Route() {
  return <ReadingPage reading={belem} />;
}
