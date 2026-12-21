import type { CatalogProduct } from "@romantize/core";
import { CandlePhoto } from "./candle-photo";
import { candlePath } from "./collections";
import { priceRange } from "./price-range";

interface CandleCardProps {
  candle: CatalogProduct;
  heading?: "h2" | "h3";
  eager?: boolean;
  /** Unset, the range of all its sizes. */
  price?: string;
}

export function CandleCard({ candle, heading: Heading = "h2", eager, price }: CandleCardProps) {
  const photo = candle.sizes[candle.sizes.length - 1]?.photo;
  return (
    <li className="card">
      <a href={candlePath(candle)}>
        {photo && <CandlePhoto photo={photo} eager={eager} />}
        <Heading>{candle.name}</Heading>
        <p>{price ?? priceRange(candle)}</p>
      </a>
    </li>
  );
}
