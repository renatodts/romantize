import type { Banner, Image } from "@romantize/core";

/**
 * The photos for a place, from the first of these banners that has any. A missing shape uses the
 * other one, cropped. Null leaves the plain background.
 */
export function bannerPhoto(...banners: Banner[]): { wide: Image; tall: Image } | null {
  for (const { wide, tall } of banners) {
    const any = wide ?? tall;
    if (any) return { wide: wide ?? any, tall: tall ?? any };
  }
  return null;
}
