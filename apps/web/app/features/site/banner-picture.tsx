import type { Image } from "@romantize/core";

interface BannerPictureProps {
  photo: { wide: Image; tall: Image } | null;
  /** The screens that get the phone's photo. */
  phone: string;
  /** For the photo on the first screen. */
  first?: boolean;
}

/** A large photo behind words that already say what it shows. */
export function BannerPicture({ photo, phone, first }: BannerPictureProps) {
  if (!photo) return null;
  const { wide, tall } = photo;
  return (
    <picture>
      <source media={phone} srcSet={tall.src} width={tall.width} height={tall.height} />
      <img {...wide} alt="" loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : undefined} />
    </picture>
  );
}
