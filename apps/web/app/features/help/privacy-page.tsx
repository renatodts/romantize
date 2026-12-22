import type { SiteCatalog } from "../site/catalog-reader";
import { CookieChoice } from "../site/cookie-notice";
import { ContactLink } from "./contact-link";
import { Company, PolicyPage } from "./policy-page";

// Every statement here describes what the code does. When the code changes, so must the text.
export function PrivacyPage({ site }: { site: SiteCatalog }) {
  return (
    <PolicyPage site={site} title="Privacidade">
      <p>Esta página explica quais dados o site da Romantize usa, para que servem e como você decide sobre eles.</p>

      <h2>Quando você fala com a gente</h2>
      <p>
        Os botões de atendimento abrem o WhatsApp. O que você escreve lá chega para nós pelo aplicativo, e usamos para
        responder e cuidar do seu pedido. O WhatsApp e o Instagram têm as próprias políticas de privacidade.
      </p>

      {site.store?.selling && (
        <>
          <h2>Quando você compra no site</h2>
          <p>
            Pedimos nome, email, WhatsApp, CPF e, para entregar, endereço. Guardamos esses dados com o seu pedido, para cobrar, emitir a
            nota fiscal, entregar e atender você.
          </p>
          <p>
            Outras empresas recebem só o que precisam para fazer a parte delas: o ViaCEP e o Melhor Envio recebem o CEP,
            para achar o endereço e calcular o frete. O Mercado Pago recebe o valor e um código do pedido, para cobrar e
            devolver. O Resend recebe o seu email e a mensagem sobre o pedido, para entregar os avisos.
          </p>
          {site.store.cards && (
            <p>
              Os dados do cartão são digitados em um formulário do Mercado Pago, dentro da página do pedido, e vão direto
              para ele. Nós não vemos nem guardamos o número. Recebemos só um código que serve para uma cobrança, e guardamos
              o número de parcelas e o valor cobrado. Para evitar fraudes, esse formulário também coleta dados do seu aparelho e
              pode guardar cookies. Ele só abre se você escolher pagar com cartão.
            </p>
          )}
          <p>
            O endereço da página do pedido tem uma chave que só você recebe. Quem tiver o link completo vê o pedido, então
            não o compartilhe. Nessas páginas não medimos visitas.
          </p>
        </>
      )}

      <h2>Nas páginas de Natal</h2>
      <p>
        As páginas abertas pelo QR Code das velas de Natal convidam você a deixar nome, e-mail e WhatsApp. É opcional.
        Guardamos o que você enviar, junto com a vela que você abriu, para conhecer nossos clientes e mandar novidades da Romantize.
      </p>
      <p>Essas páginas também carregam letras do Google Fonts, e com isso o Google recebe o endereço de internet do seu aparelho.</p>

      <h2 id="cookies">Medição de visitas e cookies</h2>
      <p>
        Usamos o Gerenciador de Tags do Google para saber como o site é visitado. Ele pode guardar cookies no seu
        aparelho. Nas páginas da loja, ele só é carregado se você aceitar.
      </p>
      <p>
        As páginas de Natal do QR Code não mostram essa pergunta: nelas a medição começa ao abrir, a não ser que você já
        tenha recusado. A escolha abaixo vale para o site todo, neste navegador.
      </p>
      <CookieChoice />
      <p>
        Fora isso, o site guarda no seu navegador apenas esta escolha, {site.store?.selling && "as velas da sua sacola "}e o
        aviso de que você já viu o convite das páginas de Natal.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Pela Lei Geral de Proteção de Dados, você pode pedir para ver, corrigir ou apagar os dados que temos sobre você,
        e deixar de receber novidades. Basta falar com a gente.
      </p>
      <ContactLink className="text-link" />

      <h2>Quem responde pelos dados</h2>
      <Company store={site.store} />
    </PolicyPage>
  );
}
