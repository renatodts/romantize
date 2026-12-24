import { type CatalogProduct, type CatalogSize, candleText, formatPrice } from "@romantize/core";
import { type Ref, type UIEvent, useEffect, useState } from "react";
import { candleQuestion } from "../../components/whatsapp";
import { WhatsappButton } from "../../components/whatsapp-button";
import { CandleCard } from "../site/candle-card";
import { CandlePhoto } from "../site/candle-photo";
import type { SiteCatalog } from "../site/catalog-reader";
import { SidePanel, useSidePanel } from "../site/side-panel";
import { SitePage } from "../site/site-page";
import { addToBag } from "../store/bag";
import { BagContents } from "../store/bag-contents";
import { changeBag, useBag } from "../store/use-bag";
import { photosOnShow, relatedCandles, sizeOnShow } from "./candle";
import { CandleDetails } from "./candle-details";

/** `asked` is the size that the address asks for. */
export function CandlePage({ site, candle, asked }: { site: SiteCatalog; candle: CatalogProduct; asked?: string }) {
  const [chosen, setChosen] = useState(asked);
  const [order, orderInView] = useInView();
  const lines = useBag(site);
  const bag = useSidePanel();
  const [added, setAdded] = useState<string>();
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(undefined), 2000);
    return () => clearTimeout(timer);
  }, [added]);
  const size = sizeOnShow(candle, chosen);
  if (!size) return null;

  const question = candleQuestion(candle.name, size.label);
  const price = formatPrice(size.priceCents);
  const buying = size.sale === "open";
  function add(wanted: CatalogSize) {
    setAdded(changeBag((stored) => addToBag(stored, wanted)) ? "Adicionado" : "Já está no limite");
    bag.open();
  }
  const addButton = (ref?: Ref<HTMLButtonElement>) => (
    // Off until the page can answer, so that no press is lost.
    <button ref={ref} type="button" className="button" disabled={!lines} onClick={() => add(size)}>
      {added ?? "Adicionar"}
    </button>
  );
  const related = relatedCandles(candle, site.products);

  return (
    <SitePage site={site} question={question} hasOrder>
      <article className="candle">
        <CandlePhotos key={size.label} candle={candle} size={size.label} />
        <div className="candle-info">
          <h1>{candle.name}</h1>
          <p className="candle-scent">{candle.scent}</p>
          <p className="candle-price" aria-live="polite">
            {price}
          </p>
          <div className="sizes" role="group" aria-label="Tamanho">
            {candle.sizes.map(({ label }) => (
              <button key={label} type="button" aria-pressed={label === size.label} onClick={() => setChosen(label)}>
                <span>{label}</span>
              </button>
            ))}
          </div>
          {size.sale === "sold_out" && <p className="sold-out">Esgotada neste tamanho</p>}
          {buying ? (
            <div className="candle-buy">
              {addButton(order)}
              <WhatsappButton className="button button-line" message={question}>
                Tirar dúvidas no WhatsApp
              </WhatsappButton>
            </div>
          ) : (
            <WhatsappButton ref={order} className="button" message={question}>
              {size.sale === "sold_out" ? "Falar no WhatsApp" : "Pedir no WhatsApp"}
            </WhatsappButton>
          )}
          <div className="candle-text">
            {candleText(candle).map((paragraph, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the paragraphs never move
              <p key={index}>{paragraph}</p>
            ))}
          </div>
          <CandleDetails candle={candle} selling={buying} />
          {related.length > 0 && (
            <section className="related" aria-labelledby="related">
              <h2 id="related">Combina com</h2>
              <ul>
                {related.map((other) => (
                  <CandleCard key={other.slug} candle={other} heading="h3" price={priceShown(other)} />
                ))}
              </ul>
            </section>
          )}
        </div>
      </article>
      <div className="order-bar" hidden={orderInView}>
        <p>
          <strong>{candle.name}</strong> {size.label} · {size.sale === "sold_out" ? "Esgotada" : price}
        </p>
        {buying ? (
          addButton()
        ) : (
          <WhatsappButton className="button" message={question}>
            {size.sale === "sold_out" ? "WhatsApp" : "Pedir"}
          </WhatsappButton>
        )}
      </div>
      {site.store?.selling && (
        <SidePanel panel={bag} title="Sua sacola">
          {lines && <BagContents lines={lines} pickup={site.store.pickupDays != null} />}
          <a className="text-link" href="/sacola">
            Abrir a sacola
          </a>
        </SidePanel>
      )}
    </SitePage>
  );
}

/** The price of the size in the photo. */
const priceShown = (candle: CatalogProduct) => formatPrice(sizeOnShow(candle)?.priceCents ?? 0);

function CandlePhotos({ candle, size }: { candle: CatalogProduct; size: string }) {
  const photos = photosOnShow(candle, size);
  const [current, setCurrent] = useState(1);
  const follow = ({ currentTarget: strip }: UIEvent<HTMLUListElement>) =>
    setCurrent(Math.round(strip.scrollLeft / strip.clientWidth) + 1);
  return (
    <div className="candle-photos">
      <ul onScroll={follow}>
        {photos.map((photo, index) => (
          <li key={photo.src}>
            <CandlePhoto photo={photo} eager={index === 0} />
          </li>
        ))}
      </ul>
      {photos.length > 1 && (
        <p className="photo-count" aria-hidden="true">
          {current} / {photos.length}
        </p>
      )}
    </div>
  );
}

/** Whether the element is on the screen. True until it is known, so nothing flashes. */
function useInView() {
  const [element, ref] = useState<HTMLElement | null>(null);
  const [inView, setInView] = useState(true);
  useEffect(() => {
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1];
        if (last) setInView(last.isIntersecting);
      },
      // What is under the header cannot be used.
      { rootMargin: "-64px 0px 0px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [ref, inView] as const;
}
