import {
  type FieldProblem,
  formatDay,
  formatPrice,
  type LogArea,
  type LogChange,
  type LogEntry,
  type Missing,
  type SizeGap,
  type StockReason,
} from "@romantize/core";
import { ApiError } from "./api.ts";

export const reasonNames: Record<StockReason, string> = {
  production: "Produção nova",
  sale: "Venda",
  loss: "Perda ou quebra",
  count: "Correção da contagem",
  cancel: "Venda cancelada",
};

export const gapNames: Record<SizeGap, string> = {
  price: "preço",
  photo: "foto",
  package: "peso e medidas",
  stock: "estoque",
};

const fieldNames: Record<string, string> = {
  name: "nome",
  scent: "fragrância",
  mood: "momento",
  collection: "coleção",
  burnHours: "tempo de queima",
  title: "título",
  text: "frase",
  label: "nome do tamanho",
  priceCents: "preço",
  weightG: "peso",
  lengthCm: "comprimento",
  widthCm: "largura",
  heightCm: "altura",
  photo: "foto",
  photoAlt: "descrição da foto",
  stock: "estoque",
  legalName: "razão social",
  cnpj: "CNPJ",
  stateRegister: "inscrição estadual",
  cep: "CEP",
  street: "rua",
  number: "número",
  complement: "complemento",
  district: "bairro",
  city: "cidade",
  state: "estado",
  email: "email",
  whatsapp: "WhatsApp",
  originCep: "CEP de origem",
  preparationDays: "prazo de preparo",
  pickup: "retirada em Florianópolis",
};

/** The photos of a banner, each with where the site shows it. */
const bannerPhotos: Record<string, string> = {
  wide: "foto no computador",
  tall: "foto no celular",
  homeWide: "foto da página inicial no computador",
  homeTall: "foto da página inicial no celular",
  pageWide: "foto do topo no computador",
  pageTall: "foto do topo no celular",
};

const units: Record<string, string> = {
  burnHours: " h",
  weightG: " g",
  lengthCm: " cm",
  widthCm: " cm",
  heightCm: " cm",
  preparationDays: " dias",
};

/** One sentence for one change, such as `100 g: preço de R$ 50 para R$ 54,90`. */
export function describeChange({ field, size, from, to }: LogChange, area: LogArea = "product") {
  if (area === "order") return describeStep({ field, from, to });
  if (area === "sale") {
    const steps: Record<string, string> = {
      returned: "marcou o dinheiro como devolvido",
      created: "venda criada no painel",
      edited: "venda mudada no painel",
      givenUp: "o cliente desistiu: marcada como perdida no CRM",
    };
    return steps[field] ?? "marcou o pagamento como recebido";
  }
  const about = size ? `${size}: ` : "";
  if (field === "created") return area === "collection" ? "coleção criada" : "produto criado";
  if (field === "published") return to ? "publicado no site" : "retirado do site";
  if (field === "sizeAdded") return `tamanho ${size} adicionado`;
  if (field === "sizeRemoved") return `tamanho ${size} removido`;
  if (field === "sizeOrder") return `ordem dos tamanhos: ${to}`;
  if (field === "photo") return `${about}${to ? "foto trocada" : "foto removida"}`;
  if (bannerPhotos[field]) return `${bannerPhotos[field]} ${to ? "trocada" : "removida"}`;
  // Too long to repeat here.
  if (field === "description") return to ? "descrição alterada" : "descrição removida";
  if (field === "photos") return from === to ? "mais fotos: alteradas" : `mais fotos: de ${from} para ${to}`;
  if (field === "collectionOrder") return `ordem: ${to}`;
  const name = fieldNames[field] ?? field;
  if (field === "tracksStock") return `controle de estoque ${to ? "ligado" : "desligado"}`;
  if (field === "pickup") return `${name} ${to ? "ligada" : "desligada"}`;
  const text = (value: LogChange["from"]) => {
    if (value === null || value === "") return "vazio";
    return field === "priceCents" ? formatPrice(Number(value)) : `${value}${units[field] ?? ""}`;
  };
  return `${about}${name} de ${text(from)} para ${text(to)}`;
}

/** What someone of the team did with an order. */
function describeStep({ field, from, to }: LogChange) {
  const steps: Record<string, string> = {
    stage: to === "paid" ? "preparo desfeito" : "preparo começou",
    invoiceIssued: to ? "nota marcada como emitida" : "nota marcada como não emitida",
    sent: from === null ? `enviado: ${to}` : `envio corrigido: ${to}`,
    delivered: to ? "marcado como entregue" : "entrega desfeita",
    canceled: "pedido cancelado",
    shippingByCustomer: `frete da entrega por conta do cliente: ${formatPrice(Number(to))}`,
    returnByCustomer: to ? `frete da volta por conta do cliente: ${formatPrice(Number(to))}` : "frete da volta pago pelo cliente, por fora",
    refunded: `devolução de ${formatPrice(Number(to))} confirmada`,
    label: to === null ? "pediu o cancelamento da etiqueta" : `etiqueta pedida por ${formatPrice(Number(to))}`,
    returned: "o pacote voltou",
    saleChecked: to ? "mudança da venda no CRM conferida" : "conferência da venda desfeita",
    gaveUp: to ? `cancelamento pedido pelo cliente em ${formatDay(String(to))}` : "o cliente vai ficar com o pedido",
  };
  return steps[field] ?? field;
}

export function logTitle({ area, subject }: LogEntry) {
  const titles: Record<LogArea, string> = {
    product: subject,
    stock: subject,
    company: "Empresa",
    shipping: "Envio",
    collection: subject ? `Coleção ${subject}` : "Coleções",
    banner: `Página inicial: ${subject}`,
    order: `Pedido ${subject}`,
    sale: `Venda ${subject}`,
  };
  return titles[area];
}

type MissingPage = { path: string; title: string; missing: string };

/** What is missing, one entry for each page of the panel where it is filled in. */
export function groupMissing(items: Missing[]): MissingPage[] {
  const pages = new Map<string, { title: string; parts: string[] }>();
  const add = (path: string, title: string, part: string) => {
    const page = pages.get(path) ?? { title, parts: [] };
    page.parts.push(part);
    pages.set(path, page);
  };
  const ofStock = (item: Missing) => item.area === "stock";
  for (const item of [...items.filter((item) => !ofStock(item)), ...items.filter(ofStock)]) {
    if ("field" in item) {
      const name = fieldNames[item.field] ?? item.field;
      if (item.area === "company") add("/admin/empresa", "Empresa", name);
      else add("/admin/envio", "Envio", name);
    } else if (item.area === "stock") add("/admin/estoque", "Estoque", `${item.product} ${item.size}`);
    else add(`/admin/produtos/${item.productId}`, item.product, `${listGaps(item.gaps)} (${item.size})`);
  }
  return [...pages].map(([path, { title, parts }]) => ({ path, title, missing: parts.join(", ") }));
}

export function listGaps(gaps: SizeGap[]) {
  return gaps.map((gap) => gapNames[gap]).join(", ");
}

/** What to write beside a refused field. `field` may be a path, such as `sizes.0.price`. */
export function fieldMessage(field: string, problem: FieldProblem | undefined) {
  if (!problem) return undefined;
  const name = field.split(".").pop() ?? "";
  if (problem === "required") return name === "photo" ? "Escolha uma foto." : "Preencha este campo.";
  if (problem === "too_long") return "O texto é longo demais.";
  if (problem === "duplicate") {
    return name === "label" ? "Já existe um tamanho com este nome." : "Já existe uma coleção com este nome.";
  }
  if (problem === "unchanged") return "A quantidade é a mesma de antes.";
  const invalid: Record<string, string> = {
    price: "Use um preço como 69,90.",
    weight: "Use o peso em gramas, só números, até 30000.",
    length: "Use centímetros inteiros, de 1 a 100.",
    width: "Use centímetros inteiros, de 1 a 100.",
    height: "Use centímetros inteiros, de 1 a 100.",
    burnHours: "Use horas inteiras, de 1 a 500.",
    quantity: "Use um número inteiro, de 0 a 100000.",
    invoiceKey: "A chave tem 44 números. Confira na nota.",
    stateRegister: "Use só os números, de 8 a 14.",
    day: "Use um dia entre o pagamento e o fim do prazo de 7 dias depois da entrega.",
    returnPrice: "Use um valor como 20,00, menor do que o cliente pagou.",
    tracking: "Use só letras, números, pontos e traços, até 40.",
    cnpj: "Este CNPJ não existe. Confira os números.",
    cep: "Use um CEP como 88010-000.",
    originCep: "Use um CEP como 88010-000.",
    state: "Use a sigla do estado, como SC.",
    email: "Este email não parece completo.",
    whatsapp: "Use o DDD e o número, como 48 93618-2576.",
    preparationDays: "Use dias inteiros, de 0 a 60.",
    password: "Use pelo menos 8 caracteres.",
  };
  return invalid[name] ?? "Confira este campo.";
}

/** What to say when something other than a field went wrong. */
export function errorMessage(error: unknown) {
  const code = error instanceof ApiError ? error.code : "unknown";
  const messages: Record<string, string> = {
    offline: "Sem resposta. Confira a internet e tente de novo.",
    invalid: "Confira os campos marcados.",
    changed_elsewhere: "Outra pessoa mudou isto depois que você abriu a página. Nada foi salvo.",
    not_found: "Isto não existe mais.",
    not_now: "O pedido mudou, e isto não se aplica mais. A página já mostra como ele está agora.",
    crm_waiting: "O CRM ainda não respondeu ao último pedido sobre esta venda. Espere a resposta, ou deixe para lá.",
    has_label: "Este pedido tem uma etiqueta. Cancele a etiqueta antes de voltar para A preparar.",
    asked_to_cancel: "O cliente pediu para cancelar este pedido. Decida isso antes de preparar ou enviar.",
    message_unsure: "A última mensagem ainda pode sair, e o cliente receberia duas. Nada foi enviado agora.",
    message_sent: "Uma mensagem já saiu enquanto você conferia, então esta não foi enviada. Ela está no histórico.",
    no_label:
      "A transportadora escolhida pelo cliente não faz esta entrega com uma etiqueta daqui. Envie por fora e marque como enviado.",
    other_origin:
      "O CEP de origem do envio é diferente do CEP da empresa, e a etiqueta sairia com o endereço errado. Iguale os dois, ou envie por fora e marque como enviado.",
    refund_over:
      "Este pedido foi pago há mais de 180 dias, e o Mercado Pago não devolve mais. Combine a devolução com o cliente por fora.",
    not_returned: "O Mercado Pago ainda não mostra nenhuma devolução nesta venda. Confira por lá e tente de novo em instantes.",
    card_checking: "O pagamento com o cartão ainda está sendo conferido. Espere a resposta para cancelar.",
    price_changed: "O preço da etiqueta mudou, e nada foi pago. Confira o novo valor.",
    label_refused: "O Melhor Envio recusou a etiqueta.",
    unavailable: "O serviço não respondeu. Tente de novo em instantes. O que já foi pago não é pago de novo.",
    store_off: "A loja está desligada neste endereço.",
    not_an_image: "Este arquivo não é uma foto JPEG, PNG ou WebP.",
    too_large: "A foto é grande demais. O limite é 15 MB e 50 megapixels.",
    panel_not_configured: "O painel ainda não foi configurado neste endereço.",
    invite_expired: "Este convite não vale mais. Peça um novo.",
    INVALID_EMAIL_OR_PASSWORD: "Email ou senha incorretos.",
    INVALID_PASSWORD: "Senha incorreta.",
    INVALID_CODE: "Código incorreto. Confira o aplicativo e tente o código mais novo.",
    INVALID_BACKUP_CODE: "Este código de recuperação não existe ou já foi usado.",
    TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Muitas tentativas. Volte e digite a senha de novo.",
    INVALID_TWO_FACTOR_COOKIE: "O tempo para digitar o código acabou. Volte e digite a senha de novo.",
    ACCOUNT_TEMPORARILY_LOCKED: "Muitas tentativas. Espere alguns minutos antes de tentar de novo.",
    TOTP_ALREADY_ENABLED: "As duas etapas já estão prontas. Entre com a senha e o código.",
  };
  if (error instanceof ApiError && error.status === 429 && !messages[code]) {
    return "Muitas tentativas. Espere um pouco antes de tentar de novo.";
  }
  return messages[code] ?? "Algo deu errado. Tente de novo.";
}
