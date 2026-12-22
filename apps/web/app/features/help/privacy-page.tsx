import { hasStore, type SiteCatalog } from "../site/catalog-reader";
import { CookieChoice } from "../site/cookie-notice";
import { ContactLink } from "./contact-link";
import { Company, PolicyPage } from "./policy-page";

// Every statement here describes what the code does. When the code changes, so must the text.
export function PrivacyPage({ site }: { site: SiteCatalog }) {
  // While sales are paused, the data of the orders that were made is still here.
  const buys = hasStore(site);
  return (
    <PolicyPage site={site} title="Privacidade">
      <p>Esta página explica quais dados o site da Romantize usa, para que servem e como você decide sobre eles.</p>

      <h2>Quem responde pelos dados</h2>
      <Company store={site.store} />
      <p>É também com a gente que você fala sobre os seus dados, pelo contato no fim desta página.</p>

      <h2>Quando você fala com a gente</h2>
      <p>
        Os botões de atendimento abrem o WhatsApp. O que você escreve lá chega para nós pelo aplicativo, e usamos para
        responder e cuidar do seu pedido. O WhatsApp e o Instagram têm as próprias políticas de privacidade.
      </p>

      {buys && (
        <>
          <h2>Quando você compra no site</h2>
          <p>
            Pedimos nome, email, WhatsApp, CPF e, para entregar, endereço. Guardamos esses dados com o seu pedido, para cobrar, emitir a
            nota fiscal, entregar e atender você.
          </p>
          <p>
            Outras empresas recebem só o que precisam para fazer a parte delas: o ViaCEP e o Melhor Envio recebem o CEP,
            para achar o endereço e calcular o frete. Para fazer a etiqueta da entrega, o Melhor Envio e a transportadora
            recebem também o seu nome, CPF, endereço, email e WhatsApp, e o que vai no pacote. O Mercado Pago recebe o seu nome, email e CPF, o valor e um código do pedido, para cobrar, evitar fraudes e
            devolver o dinheiro. O Resend recebe o seu email e a mensagem sobre o pedido, para entregar os avisos.
          </p>
          <p>
            O nosso sistema de atendimento pelo WhatsApp também recebe o seu nome, WhatsApp e email, as velas, o valor e o
            andamento do pedido, para quem conversa com você saber do que se trata, e envia as mensagens que escrevemos para você. O CPF e o endereço não vão para ele. Quando
            você combina uma compra pelo WhatsApp, ele manda para cá o seu contato e o que foi combinado.
            Se você já passou o CPF ou o endereço na conversa, podemos guardar os dois aqui, para o link da compra vir preenchido. Sem o
            pagamento, eles são apagados em até 60 dias.
          </p>
          <p>
              Se você pagar com cartão, os dados dele são digitados em um formulário do Mercado Pago, dentro da página do pedido, e vão direto
              para ele. Nós não vemos nem guardamos o número. Recebemos só um código que serve para uma cobrança, e guardamos
              o número de parcelas e o valor cobrado. Para evitar fraudes, esse formulário também coleta dados do seu aparelho e
              pode guardar cookies. Ele só abre se você escolher pagar com cartão.
          </p>
          <p>
            O endereço da página do pedido tem uma chave que só você recebe. Quem tiver o link completo vê o pedido, então
            não o compartilhe. Nessas páginas não medimos visitas.
          </p>
        </>
      )}

      {site.store?.accounts && (
        <>
          <h2>Quando você cria uma conta</h2>
          <p>
            A conta é opcional. Ela guarda nome, email, os endereços que você salvar e, se você quiser, WhatsApp e CPF,
            para preencher as próximas compras e mostrar os seus pedidos. Da senha guardamos só um código que não permite
            descobri-la. Para proteger a conta, cada entrada guarda também a data, o endereço de internet e o navegador
            usado, e o seu navegador recebe um cookie que mantém a conta aberta por até 30 dias sem uso.
          </p>
          <p>
            Os links para confirmar o email e criar uma nova senha também são entregues pelo Resend. As compras feitas
            sem conta só aparecem nela depois que você confirma que o email é seu.
          </p>
          <p>
            Você pode mudar esses dados ou apagar a conta quando quiser, em <a href="/conta/dados">Seus dados</a>. Os
            pedidos continuam conosco, com os dados da compra, para a nota fiscal e o atendimento, e também o registro
            dos emails que enviamos. Se o seu email estiver confirmado, apagamos junto a cópia do seu contato que veio do
            atendimento e as compras combinadas que ninguém pagou. Para sair também do atendimento, fale com a gente.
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
        Fora isso, o site guarda no seu navegador apenas esta escolha, {site.store?.selling && "as velas da sua sacola, "}
        {site.store?.accounts && "o cookie da conta, se você entrar nela, "}e o aviso de que você já viu o convite das páginas de Natal.
      </p>

      <h2>Por que podemos usar os seus dados</h2>
      <p>A Lei Geral de Proteção de Dados, a LGPD, pede um motivo para cada uso. Estes são os nossos, do artigo 7º:</p>
      <ul>
        {buys && (
          <>
            <li>Vender, cobrar, entregar, devolver e manter a sua conta: cumprir o que combinamos com você.</li>
            <li>Emitir a nota fiscal e guardar os registros da venda: cumprir a lei.</li>
          </>
        )}
        <li>Responder ao seu contato: atender ao que você pediu.</li>
        <li>Proteger o site e as compras contra fraudes e abusos: o nosso interesse legítimo, só com o que é preciso.</li>
        <li>Mandar novidades e, nas páginas da loja, medir as visitas: a sua autorização, que você pode retirar quando quiser.</li>
      </ul>

      <h2>Com quem os dados ficam</h2>
      <p>
        Não vendemos os seus dados. Eles ficam no nosso servidor, só a equipe da Romantize os vê, e as empresas citadas
        nesta página recebem a parte que cabe a cada uma. O Google
        {buys ? " e o Resend guardam" : " guarda"} dados também fora do Brasil. Podemos ter de entregar dados a uma autoridade, quando a lei
        manda.
      </p>

      <h2>Por quanto tempo guardamos</h2>
      {buys && (
        <p>
          Os dados dos pedidos ficam guardados pelo tempo que as leis de impostos e de defesa do consumidor pedem, e
          enquanto servirem para nos defender em um processo. Os da conta ficam até você apagá-la.
        </p>
      )}
      <p>
        Nenhum pedido, conta ou contato é apagado sozinho. Se quiser que os seus dados saiam antes, é só pedir, e apagamos o que a lei não nos obriga
        a guardar. As cópias de segurança ainda têm o que foi apagado por até 14 dias.
      </p>
      <p className="draft">Ainda em definição: por quanto tempo guardamos os contatos deixados nas páginas de Natal.</p>

      <h2>Como protegemos</h2>
      <p>
        O site só funciona com conexão segura, e a equipe entra no painel com senha e um código que muda a cada 30
        segundos. Usamos por até uma hora o endereço de internet do seu aparelho para barrar quem abusa do site. Nenhum sistema é infalível. Se acontecer algo com os seus dados que possa prejudicar você, avisamos
        você e a Autoridade Nacional de Proteção de Dados, a ANPD.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Pelo artigo 18 da LGPD, você pode saber se temos dados seus e pedir para ver, corrigir, levar para outro lugar ou
        apagar esses dados, saber com quem foram compartilhados, retirar uma autorização e deixar de receber novidades. É de graça:
        basta falar com a gente. Respondemos nos prazos da lei e podemos pedir algo que confirme que é você. Se a
        resposta não resolver, você pode reclamar à ANPD ou a um órgão de defesa do consumidor.
      </p>
      <ContactLink className="text-link" />

      <h2>Mudanças nesta página</h2>
      <p>Quando o uso dos dados mudar, mudamos esta página antes.</p>
    </PolicyPage>
  );
}
