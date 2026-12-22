import { hasStore, type SiteCatalog } from "../site/catalog-reader";
import { GiveUpContact } from "../site/give-up-contact";
import { Company, PolicyPage } from "./policy-page";

export function TermsPage({ site }: { site: SiteCatalog }) {
  return (
    <PolicyPage site={site} title="Termos">
      <p>Estes termos valem para quem visita o site e para quem compra nele.</p>
      <h2>Quem vende</h2>
      <Company store={site.store} />
      <h2>As velas</h2>
      <p>
        Cada vela é feita à mão. Por isso, a cor, a superfície da cera e o rótulo podem variar um pouco de uma para outra
        e em relação às fotos. O aroma, o tamanho e o preço são os que estão na página de cada vela.
      </p>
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
            Os preços são em reais e valem os do momento do pedido, mesmo que mudem depois. Confira os seus dados antes de
            pagar. A compra fica fechada quando o pagamento é aprovado, e a confirmação chega no seu email, com um link
            para a página do pedido.
          </p>
          <p>
            Pôr uma vela na sacola não a reserva. Ela fica reservada quando você faz o pedido, por uma hora. Se o tempo
            acabar sem o pagamento, o pedido é encerrado e nada é cobrado. Se um pagamento chegar depois disso e a vela
            já tiver acabado, cancelamos o pedido e devolvemos todo o valor.
          </p>
          <Cancel store={site.store} />
        </>
      ) : hasStore(site) ? (
        <>
          <p>
            As compras pelo site estão pausadas. Por enquanto, os pedidos novos são feitos pelo WhatsApp: na conversa
            confirmamos se a vela está disponível, o frete, o prazo e o pagamento.
          </p>
          <p>Se você já comprou pelo site, o seu pedido continua valendo, e você o acompanha na página do pedido.</p>
          <Cancel store={site.store} />
        </>
      ) : (
        <p>
          Os pedidos são feitos pelo WhatsApp. Na conversa confirmamos se a vela está disponível, o frete, o prazo e o
          pagamento. O site ainda não recebe pagamentos.
        </p>
      )}
      <p>Para comprar, é preciso ter 18 anos ou estar com o seu responsável.</p>
      <h2>Entrega</h2>
      <p>
        O prazo é o informado no pedido, em dias úteis, contado do pagamento. Se ele não for cumprido, você pode escolher
        entre continuar esperando a entrega, receber um produto equivalente ou cancelar e ter de volta o que pagou. É o
        que garante o artigo 35 do Código de Defesa do Consumidor. Veja também{" "}
        <a href="/envio-e-trocas">Envio e trocas</a>.
      </p>
      <h2>Se a vela tiver um defeito</h2>
      <p>
        Fale com a gente em até 30 dias depois de receber ou, se o defeito só aparecer com o uso, em até 30 dias depois
        de ele aparecer. Se não resolvermos em 30 dias, você escolhe: outra vela igual, o dinheiro de volta ou ficar com ela e receber de volta uma parte do preço. São os
        prazos dos artigos 18 e 26 do Código de Defesa do Consumidor.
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
      <h2>Mudanças e lei</h2>
      <p>
        Podemos mudar estes termos, e para cada compra valem os do dia em que ela foi feita. Vale a lei brasileira. Fale com a gente
        primeiro, que quase tudo se resolve na conversa. Se for preciso ir à Justiça, você pode usar a da cidade onde mora.
      </p>
    </PolicyPage>
  );
}

/** For an order made on the site, whether it sells now or not. */
function Cancel({ store }: Pick<SiteCatalog, "store">) {
  return (
    <p>
      Enquanto não pagou, você pode cancelar na página do pedido. Depois de pagar, pode desistir da compra até 7 dias
      depois de receber as velas: peça o cancelamento na mesma página, <GiveUpContact store={store} />. Devolvemos todo o
      valor pelo mesmo meio do pagamento.
    </p>
  );
}
