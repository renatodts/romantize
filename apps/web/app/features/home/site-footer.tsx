import { generalQuestion, whatsappPhone, whatsappUrl } from "../../components/whatsapp";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap footer-inner">
        <p>Romantize Home</p>
        <p>Florianópolis, SC · Velas artesanais</p>
        <p>
          <a href={whatsappUrl(generalQuestion)}>{whatsappPhone.display}</a>
        </p>
      </div>
    </footer>
  );
}
