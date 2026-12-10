import "server-only";

import {
  dadosDoTextoDoPdf,
  interpretarRespostaDaVisao,
  PEDIDO_DA_VISAO,
  resumoDoDocumento,
  textoDoPdf,
  type DadosDoDocumento,
} from "./leitura-documento";
import type { OriginalAceito } from "./original";
import { transcricaoDisponivel, transcrever } from "./transcricao";

/**
 * Do original ao texto que a equipe confere — o mesmo caminho para o upload
 * pela tela e para o WhatsApp:
 *
 * - **áudio** → transcrição (Groq Whisper), como sempre;
 * - **foto** → leitura por modelo de visão (fornecedor, total, data, número),
 *   ou a legenda que veio com ela;
 * - **PDF** → o texto do próprio arquivo primeiro; PDF digitalizado (sem
 *   texto) cai para a visão quando houver como — hoje não há (render de
 *   página exige canvas nativo no servidor: docs/06), e volta com aviso.
 *
 * **A visão é desligada por padrão.** Só liga com `GROQ_MODELO_VISAO`
 * configurado, além da `GROQ_API_KEY`: mandar a foto de uma nota a um
 * operador externo é a mesma questão de LGPD do áudio (docs/06), e quem liga
 * é quem decidiu. Sem ela, a foto é guardada e a equipe digita o que ela
 * mostra — como antes.
 *
 * Nada aqui lança por falha de leitura: o original é o que importa guardar.
 */

const ENDERECO_CHAT = "https://api.groq.com/openai/v1/chat/completions";

export function visaoDisponivel(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim() && process.env.GROQ_MODELO_VISAO?.trim());
}

export type Leitura = {
  /** O texto da alimentação (transcrição, resumo da foto, texto do PDF), com a origem. */
  texto: { texto: string; origem: string } | null;
  /** Campos lidos de foto/PDF; `null` no áudio. */
  dados: DadosDoDocumento | null;
  /** Para a equipe (tela) — por que veio sem texto. */
  aviso: string | null;
};

export async function lerOriginal(conteudo: Uint8Array, original: OriginalAceito, legenda: string | null): Promise<Leitura> {
  if (original.tipo === "audio") {
    if (!transcricaoDisponivel()) {
      return { texto: null, dados: null, aviso: "Transcrição automática desligada neste ambiente. Ouça o áudio e digite o que foi dito." };
    }
    try {
      return { texto: await transcrever(conteudo, original), dados: null, aviso: null };
    } catch (erro) {
      console.error("[alimentacoes] transcrição falhou", erro);
      return { texto: null, dados: null, aviso: "O áudio foi guardado, mas a transcrição automática falhou. Ouça e digite o que foi dito." };
    }
  }

  if (original.tipo === "documento") {
    const paginas = await textoDasPaginas(conteudo);
    const texto = paginas ? textoDoPdf(paginas) : "";
    if (texto.length >= 20) {
      const dados = dadosDoTextoDoPdf(texto);
      return { texto: { texto: legenda ? `${legenda}\n\n${texto}` : texto, origem: "pdf:texto" }, dados, aviso: null };
    }
    return {
      texto: legenda ? { texto: legenda, origem: "whatsapp:legenda" } : null,
      dados: null,
      aviso: "PDF sem texto (digitalizado): a leitura automática não alcança. Abra o PDF e escreva o que ele mostra.",
    };
  }

  // Foto.
  if (visaoDisponivel()) {
    try {
      const dados = await lerFotoPorVisao(conteudo, original.mime);
      const resumo = resumoDoDocumento(dados, "foto");
      return {
        texto: { texto: legenda ? `${legenda}\n\n${resumo}` : resumo, origem: `groq-visao:${process.env.GROQ_MODELO_VISAO!.trim()}` },
        dados,
        aviso: null,
      };
    } catch (erro) {
      console.error("[alimentacoes] leitura da foto falhou", erro);
    }
  }
  if (legenda) return { texto: { texto: legenda, origem: "whatsapp:legenda" }, dados: null, aviso: null };
  return { texto: null, dados: null, aviso: "Foto guardada. Escreva o que ela mostra para o Portal sugerir os campos." };
}

async function textoDasPaginas(conteudo: Uint8Array): Promise<string[] | null> {
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(conteudo));
    const { text } = await extractText(pdf, { mergePages: false });
    return Array.isArray(text) ? text : [String(text)];
  } catch (erro) {
    console.error("[alimentacoes] texto do PDF não saiu", erro);
    return null;
  }
}

/** Lança em qualquer falha — quem chama segue com a legenda ou sem texto. */
async function lerFotoPorVisao(conteudo: Uint8Array, mime: string): Promise<DadosDoDocumento> {
  const chave = process.env.GROQ_API_KEY!.trim();
  const modelo = process.env.GROQ_MODELO_VISAO!.trim();
  const imagem = `data:${mime};base64,${Buffer.from(conteudo).toString("base64")}`;

  const resposta = await fetch(ENDERECO_CHAT, {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: modelo,
      temperature: 0,
      max_completion_tokens: 600,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PEDIDO_DA_VISAO },
            { type: "image_url", image_url: { url: imagem } },
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!resposta.ok) {
    const detalhe = await resposta.text().catch(() => "");
    throw new Error(`Groq (visão) respondeu ${resposta.status}: ${detalhe.slice(0, 300)}`);
  }
  const json = (await resposta.json()) as { choices?: { message?: { content?: unknown } }[] };
  const texto = json.choices?.[0]?.message?.content;
  if (typeof texto !== "string") throw new Error("Groq (visão) não devolveu texto");
  return interpretarRespostaDaVisao(texto);
}
