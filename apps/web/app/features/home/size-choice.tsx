import type { CatalogProduct, CatalogSize } from "@romantize/core";
import { useState } from "react";

/** The size on show: the last one, the largest, until the visitor picks another. */
export function useSize({ sizes }: CatalogProduct) {
  const [label, setLabel] = useState<string>();
  const size = sizes.find((option) => option.label === label) ?? (sizes[sizes.length - 1] as CatalogSize);
  return { size, choose: (option: CatalogSize) => setLabel(option.label) };
}

interface SizeChoiceProps {
  product: CatalogProduct;
  size: CatalogSize;
  onChoose: (size: CatalogSize) => void;
}

export function SizeChoice({ product, size, onChoose }: SizeChoiceProps) {
  return (
    <div className="sizes" role="group" aria-label={`Tamanho de ${product.name}`}>
      {product.sizes.map((option) => (
        <button
          key={option.label}
          type="button"
          aria-pressed={option === size}
          onClick={() => onChoose(option)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
