import type { SiteCatalog } from "../site/catalog-reader";
import { Company, PolicyPage } from "./policy-page";

export function TermsPage({ site }: { site: SiteCatalog }) {
  return (
    <PolicyPage site={site} title="Termos">
      <h2>O site</h2>
      <p>Este site apresenta as velas da Romantize, com aromas, tamanhos e preços.</p>
      <h2>Pedidos</h2>
      {site.store?.selling ? (
        <>
          <p>
            Você pode comprar pelo site ou pelo WhatsApp. No site, o preço, o frete e o prazo aparecem antes de você
            pagar. O pagamento é pelo Mercado Pago, por Pix
            {site.store.cards &&
              " ou com cartão, de uma vez ou parcelado. Os juros do parcelamento, quando houver, são de quem compra e aparecem no total antes de você pagar"}
            .
          </p>
          <p>
            Pôr uma vela na sacola não a reserva. Ela fica reservada quando você faz o pedido, por uma hora. Se o tempo
            acabar sem o pagamento, o pedido é encerrado e nada é cobrado. Se um pagamento chegar depois disso e a vela
            já tiver acabado, cancelamos o pedido e devolvemos todo o valor.
          </p>
          <p>
            Você pode cancelar na página do pedido enquanto não pagou e por 7 dias depois do pagamento, se o preparo ainda
            não começou. Depois disso, pode desistir da compra na mesma página até 7 dias depois de receber as velas.
            Devolvemos todo o valor pelo mesmo meio do pagamento.
          </p>
        </>
      ) : (
        <p>
          Os pedidos são feitos pelo WhatsApp. Na conversa confirmamos se a vela está disponível, o frete, o prazo e o
          pagamento. O site ainda não recebe pagamentos.
        </p>
      )}
      <p>
        Veja também <a href="/envio-e-trocas">Envio e trocas</a>.
      </p>
      {site.store?.accounts && (
        <>
          <h2>Conta</h2>
          <p>
            Você pode comprar com ou sem conta. Se criar uma, use o seu próprio email e não conte a senha a ninguém. Você
            pode apagar a conta quando quiser, e isso não cancela os pedidos já feitos.
          </p>
        </>
      )}
      <h2>Uso das velas</h2>
      <p>
        Velas têm chama e pedem cuidado. Antes de usar, leia <a href="/como-acender">Como acender</a>.
      </p>
      <h2>Textos, fotos e marca</h2>
      <p>O nome, o logo, os textos e as fotos do site são da Romantize. Para usar algum deles, fale com a gente antes.</p>
      <h2>Seus direitos</h2>
      <p>
        Nada aqui diminui os direitos que a lei brasileira dá a quem compra. Sobre os seus dados, leia{" "}
        <a href="/privacidade">Privacidade</a>.
      </p>
      <h2>Quem somos</h2>
      <Company store={site.store} />
    </PolicyPage>
  );
}
