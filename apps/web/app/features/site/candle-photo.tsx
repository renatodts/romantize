import type { Photo } from "@romantize/core";
import { fillsFrame } from "./photo-frame";

interface CandlePhotoProps {
  photo: Photo;
  /** For the photos on the first screen. */
  eager?: boolean;
}

export function CandlePhoto({ photo, eager }: CandlePhotoProps) {
  return (
    <span className={fillsFrame(photo) ? "frame" : "frame frame-whole"}>
      <img {...photo} alt={photo.alt} loading={eager ? "eager" : "lazy"} />
    </span>
  );
}
