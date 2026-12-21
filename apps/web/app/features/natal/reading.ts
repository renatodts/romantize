import type { CandleSlug } from "@romantize/core";
import type { ReactNode } from "react";

/** Marks the small star between two parts of a meditation. */
export const PAUSE = Symbol("pause");

export interface ScentNote {
  label: string;
  text: string;
  /** SVG content drawn in a 64 by 64 box. */
  drawing: ReactNode;
}

export interface Motif {
  file: string;
  width: number;
  height: number;
}

export interface Reading {
  slug: CandleSlug;
  name: string;
  description: string;
  themeColor: string;
  epigraph: { text: string; source: string };
  meditation: (string | typeof PAUSE)[];
  aroma: string;
  notes: ScentNote[];
  /** Eight drawings around the text. reading.css places each one by its position in the list. */
  motifs: Motif[];
}

export function readingPath(slug: CandleSlug) {
  return `/natal-2026/${slug}/`;
}

export function readingAsset(slug: CandleSlug, file: string) {
  return `${readingPath(slug)}assets/${file}`;
}
