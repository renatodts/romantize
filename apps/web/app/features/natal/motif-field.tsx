import type { CandleSlug } from "@romantize/core";
import { type Motif, readingAsset } from "./reading";

export function MotifField({ slug, motifs }: { slug: CandleSlug; motifs: Motif[] }) {
  return (
    <div className="field" aria-hidden="true">
      {motifs.map(({ file, width, height }, index) => (
        <img
          // biome-ignore lint/suspicious/noArrayIndexKey: the list never changes order
          key={index}
          className={`motif motif-${index + 1}`}
          src={readingAsset(slug, file)}
          alt=""
          width={width}
          height={height}
        />
      ))}
    </div>
  );
}
