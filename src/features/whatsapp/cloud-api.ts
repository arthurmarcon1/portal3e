import "server-only";

/**
 * A Cloud API oficial do WhatsApp (Meta). Só rede: baixar a mídia e responder.
 *
 * Variáveis (ver `.env.example`):
 * - `WHATSAPP_TOKEN` — token do app na Meta (Bearer). Sem ele, nada sai nem chega.
 * - `WHATSAPP_PHONE_NUMBER_ID` — id do número que responde.
 * - `WHATSAPP_APP_SECRET` — confere a assinatura do webhook (rota).
 * - `WHATSAPP_VERIFY_TOKEN` — o desafio do GET quando a Meta cadastra o webhook.
 * - `WHATSAPP_NUMEROS_PERMITIDOS` — trava da prova de conceito (docs/06, LGPD).
 * - `WHATSAPP_TRAVA` — "cadastro" troca a lista pelo cadastro de usuários (docs/08, passo 10).
 */

import { ErroDeOriginal } from "@/features/alimentacoes/original";
import { TAMANHO_MAXIMO } from "@/features/documentos/arquivo-limites";

const GRAPH = "https://graph.facebook.com";
const versao = () => process.env.WHATSAPP_GRAPH_VERSAO?.trim() || "v21.0";
const token = () => process.env.WHATSAPP_TOKEN?.trim();


export function respostaConfigurada(): boolean {
  return Boolean(token() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
}

/**
 * Duas chamadas: a primeira troca o id da mídia por uma URL temporária (vale
 * alguns minutos), a segunda baixa o arquivo — as duas com o token. Lança em
 * qualquer falha; quem chama responde ao produtor pedindo para mandar de novo.
 */
export async function baixarMidia(midiaId: string): Promise<Uint8Array> {
  const chave = token();
  if (!chave) throw new Error("WHATSAPP_TOKEN não configurado");
  const autorizacao = { Authorization: `Bearer ${chave}` };

  const meta = await fetch(`${GRAPH}/${versao()}/${encodeURIComponent(midiaId)}`, {
    headers: autorizacao,
    signal: AbortSignal.timeout(15_000),
  });
  if (!meta.ok) throw new Error(`Meta respondeu ${meta.status} ao pedir a mídia`);
  const { url, file_size } = (await meta.json()) as { url?: string; file_size?: number };
  if (!url) throw new Error("Meta não devolveu a URL da mídia");
  // O mesmo teto do upload pela tela (7 MB). Pelo tamanho que a Meta informa,
  // antes de baixar: quem mandou recebe o limite, não "não consegui abrir".
  if (file_size && file_size > TAMANHO_MAXIMO) throw new ErroDeOriginal("mídia acima de 7 MB", "grande");

  const arquivo = await fetch(url, { headers: autorizacao, signal: AbortSignal.timeout(30_000) });
  if (!arquivo.ok) throw new Error(`Meta respondeu ${arquivo.status} ao baixar a mídia`);
  const conteudo = new Uint8Array(await arquivo.arrayBuffer());
  if (conteudo.byteLength > TAMANHO_MAXIMO) throw new ErroDeOriginal("mídia acima de 7 MB", "grande");
  return conteudo;
}

/**
 * Responde em texto. Dentro da janela de 24 h depois da mensagem do produtor
 * a Meta aceita texto livre, sem template. Nunca lança: resposta que não sai
 * não pode desfazer a alimentação que já foi gravada.
 */
export async function enviarTexto(para: string, texto: string): Promise<boolean> {
  const chave = token();
  const numero = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!chave || !numero || !texto) return false;
  try {
    const resposta = await fetch(`${GRAPH}/${versao()}/${encodeURIComponent(numero)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: para, type: "text", text: { body: texto } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!resposta.ok) console.error("[whatsapp] resposta não saiu", resposta.status, await resposta.text().catch(() => ""));
    return resposta.ok;
  } catch (erro) {
    console.error("[whatsapp] resposta não saiu", erro);
    return false;
  }
}
