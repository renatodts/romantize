import type { CatalogProduct } from "@romantize/core";
import { CandlePhoto } from "./candle-photo";
import { candlePath } from "./collections";
import { priceRange } from "./price-range";

interface CandleCardProps {
  candle: CatalogProduct;
  heading?: "h2" | "h3";
  eager?: boolean;
}

export function CandleCard({ candle, heading: Heading = "h2", eager }: CandleCardProps) {
  const photo = candle.sizes[candle.sizes.length - 1]?.photo;
  return (
    <li className="card">
      <a href={candlePath(candle)}>
        {photo && <CandlePhoto photo={photo} eager={eager} />}
        <Heading>{candle.name}</Heading>
        <p>{priceRange(candle)}</p>
      </a>
    </li>
  );
}
