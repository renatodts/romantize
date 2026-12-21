import { SkipLink } from "../../components/skip-link";
import { Closing } from "./closing";
import { Hero } from "./hero";
import { House } from "./house";
import { NatalShelf } from "./natal-shelf";
import { Rituals } from "./rituals";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

export function HomePage() {
  return (
    <>
      <SkipLink to="content" />
      <SiteHeader />
      <main id="content" tabIndex={-1}>
        <Hero />
        <House />
        <NatalShelf />
        <Rituals />
        <Closing />
      </main>
      <SiteFooter />
    </>
  );
}
