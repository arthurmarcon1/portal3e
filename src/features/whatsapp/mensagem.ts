import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

/**
 * As partes puras do WhatsApp: telefone, assinatura da Meta e leitura do
 * corpo do webhook. Nada aqui fala com rede nem com banco — é o que dá para
 * testar sem a Meta.
 */

// ---------------------------------------------------------------------
// Telefone
// ---------------------------------------------------------------------

/**
 * Forma canônica de um celular brasileiro para comparar: DDD + número, com o
 * 9 na frente, sem o 55. A Meta manda `from` só com dígitos e, em número
 * antigo, sem o nono dígito ("555599123456"); o cadastro do Portal costuma
 * ter máscara e o 9 ("(55) 99912-3456"). Os dois viram "55999123456".
 *
 * Número que não parece celular do Brasil volta só com os dígitos — compara
 * igual a si mesmo e a nada mais.
 */
export function telefoneCanonico(bruto: string | null | undefined): string {
  let d = (bruto ?? "").replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  // DDD + 8 dígitos começando em 6–9 é celular sem o nono dígito.
  if (d.length === 10 && /[6-9]/.test(d[2])) d = `${d.slice(0, 2)}9${d.slice(2)}`;
  return d;
}

/**
 * Para onde responder. O WhatsApp entrega celular brasileiro antigo SEM o nono
 * dígito (`555599900001`), mas a Meta compara o destino com a forma COM o 9 —
 * respondendo ao `from` cru, a lista de destinatários do número de teste
 * recusa (erro 131030), embora seja a mesma pessoa. Celular do Brasil vai
 * sempre como 55 + DDD + 9 dígitos; qualquer outro número volta como veio.
 */
export function destinoDaResposta(from: string): string {
  const d = from.replace(/\D/g, "");
  if (d.length !== 12 || !d.startsWith("55")) return d;
  const local = telefoneCanonico(d);
  return local.length === 11 ? `55${local}` : d;
}

/** "55999123456" → "(55) •••••-3456": o suficiente para a equipe reconhecer, sem gravar o número inteiro no log. */
export function telefoneMascarado(bruto: string): string {
  const d = telefoneCanonico(bruto);
  if (d.length < 6) return "•••";
  return `(${d.slice(0, 2)}) •••••-${d.slice(-4)}`;
}

/** Lista de números liberados (env), já canônicos. Vazia = ninguém. */
/**
 * Qual trava vale no canal real (roadmap Bica, prompt 5):
 *
 * - `lista` (padrão) — prova de conceito: só os números de
 *   `WHATSAPP_NUMEROS_PERMITIDOS`, e depois o cadastro;
 * - `cadastro` — número próprio verificado: qualquer telefone de um usuário
 *   ativo do Portal; o resto é recusado com educação e auditado.
 *
 * Só a palavra exata `cadastro` em `WHATSAPP_TRAVA` liga o modo aberto.
 * Variável ausente, vazia ou com erro de digitação continua na lista — errar
 * para o lado fechado. Ligar é decisão de LGPD (docs/06), não de deploy.
 */
export function modoDaTrava(valor: string | undefined): "lista" | "cadastro" {
  return valor?.trim().toLowerCase() === "cadastro" ? "cadastro" : "lista";
}

export function numerosPermitidos(valor: string | undefined): Set<string> {
  return new Set(
    (valor ?? "")
      .split(/[,;]+/)
      .map(telefoneCanonico)
      .filter((n) => n.length >= 10),
  );
}

// ---------------------------------------------------------------------
// Assinatura
// ---------------------------------------------------------------------

/**
 * A Meta assina o corpo cru com HMAC-SHA256 do segredo do app e manda em
 * `X-Hub-Signature-256: sha256=<hex>`. Comparação em tempo constante. Sem
 * segredo, sem cabeçalho ou com formato estranho: inválida.
 */
export function assinaturaValida(corpo: string, cabecalho: string | null, segredo: string | undefined): boolean {
  if (!segredo || !cabecalho?.startsWith("sha256=")) return false;
  const recebida = Buffer.from(cabecalho.slice("sha256=".length), "hex");
  const esperada = createHmac("sha256", segredo).update(corpo, "utf8").digest();
  return recebida.length === esperada.length && timingSafeEqual(recebida, esperada);
}

/** Comparação em tempo constante para o token de verificação do GET. */
export function mesmoSegredo(recebido: string | null, esperado: string | undefined): boolean {
  if (!recebido || !esperado) return false;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------------------------------------------------------------------
// Corpo do webhook
// ---------------------------------------------------------------------

export type MensagemRecebida = {
  /** `wamid` da Meta — único por mensagem; é ele que barra o reenvio. */
  id: string;
  /** Telefone de quem mandou, como a Meta manda (só dígitos, com 55). */
  de: string;
  tipo: "audio" | "imagem" | "documento" | "texto" | "outro";
  /** Id da mídia na Meta, para baixar. `null` em texto. */
  midiaId: string | null;
  /** Texto da mensagem, ou a legenda da foto ou do PDF. */
  texto: string | null;
};

const esquemaMidia = z.object({ id: z.string() }).passthrough();

const esquemaMensagem = z
  .object({
    id: z.string(),
    from: z.string(),
    type: z.string(),
    audio: esquemaMidia.optional(),
    voice: esquemaMidia.optional(),
    image: esquemaMidia.extend({ caption: z.string().optional() }).optional(),
    document: esquemaMidia.extend({ caption: z.string().optional(), mime_type: z.string().optional() }).optional(),
    text: z.object({ body: z.string() }).optional(),
  })
  .passthrough();

const esquemaWebhook = z
  .object({
    object: z.string().optional(),
    entry: z
      .array(
        z
          .object({
            changes: z
              .array(z.object({ value: z.object({ messages: z.array(z.unknown()).optional() }).passthrough() }).passthrough())
              .default([]),
          })
          .passthrough(),
      )
      .default([]),
  })
  .passthrough();

/**
 * As mensagens de um POST da Meta. Ignora o que não é mensagem (status de
 * entrega, leitura) e mensagem com forma inesperada — o webhook nunca lança
 * por causa do corpo, senão a Meta reenvia para sempre.
 */
export function mensagensDoWebhook(corpo: unknown): MensagemRecebida[] {
  const lido = esquemaWebhook.safeParse(corpo);
  if (!lido.success) return [];

  const brutas = lido.data.entry.flatMap((e) => e.changes.flatMap((c) => c.value.messages ?? []));
  return brutas.flatMap((bruta): MensagemRecebida[] => {
    const m = esquemaMensagem.safeParse(bruta);
    if (!m.success) return [];
    const { id, from, type } = m.data;
    if (type === "audio" || type === "voice") {
      const midia = m.data.audio ?? m.data.voice;
      return midia ? [{ id, de: from, tipo: "audio", midiaId: midia.id, texto: null }] : [];
    }
    if (type === "image" && m.data.image) {
      return [{ id, de: from, tipo: "imagem", midiaId: m.data.image.id, texto: m.data.image.caption?.trim() || null }];
    }
    // Só PDF: planilha (Excel) não entra pelo WhatsApp — vai pela importação
    // (roadmap Bica, prompt 4). Outro documento cai em "outro" e o produtor
    // ouve o que pode mandar.
    if (type === "document" && m.data.document?.mime_type?.toLowerCase().split(";")[0].trim() === "application/pdf") {
      return [{ id, de: from, tipo: "documento", midiaId: m.data.document.id, texto: m.data.document.caption?.trim() || null }];
    }
    if (type === "text" && m.data.text) {
      return [{ id, de: from, tipo: "texto", midiaId: null, texto: m.data.text.body.trim() || null }];
    }
    return [{ id, de: from, tipo: "outro", midiaId: null, texto: null }];
  });
}
