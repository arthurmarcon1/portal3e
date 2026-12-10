import { z } from "zod";

import type { Extracao } from "./extracao";

/**
 * O que se lê de uma foto (nota, cupom, recibo) ou de um PDF: fornecedor,
 * valor total, data e número do documento. Puro, sem rede: interpreta a
 * resposta do modelo de visão e o texto do PDF.
 *
 * Mesma regra do áudio (roadmap Bica, prompt 4): **o que não foi encontrado
 * fica em branco**, com aviso. Valor que não é número positivo, data que não
 * é data — viram `null`, nunca um palpite.
 */

export type DadosDoDocumento = {
  fornecedor: string | null;
  /** Valor total, em reais. */
  valor: number | null;
  /** `aaaa-mm-dd`. */
  data: string | null;
  numero: string | null;
  /** Descrição curta dos itens, para sugerir a rubrica. */
  itens: string[];
};

export const SEM_DADOS: DadosDoDocumento = { fornecedor: null, valor: null, data: null, numero: null, itens: [] };

/** O pedido ao modelo de visão. Português, JSON fechado, e a ordem de não inventar. */
export const PEDIDO_DA_VISAO = [
  "Você lê fotos de notas fiscais, cupons e recibos de uma fazenda no Brasil.",
  "Responda SÓ com um objeto JSON, sem texto em volta, com estas chaves:",
  '{"fornecedor": string|null, "valor_total": number|null, "data": "AAAA-MM-DD"|null, "numero": string|null, "itens": string[]}',
  "- fornecedor: o nome de quem vendeu (razão social ou nome fantasia), como está escrito.",
  "- valor_total: o TOTAL pago, em reais, com ponto decimal (ex.: 1234.56).",
  "- data: a data de emissão.",
  "- numero: o número da nota, do cupom ou do recibo.",
  "- itens: até 5 descrições curtas do que foi comprado.",
  "Se um campo não estiver legível ou não existir na imagem, use null (ou [] em itens).",
  "NUNCA estime nem invente valor, data ou nome. Em dúvida, null.",
].join("\n");

const textoOuNulo = z
  .unknown()
  .transform((v) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, 200) : null));

const esquemaResposta = z.object({
  fornecedor: textoOuNulo.optional(),
  valor_total: z.unknown().optional(),
  data: z.unknown().optional(),
  numero: textoOuNulo.optional(),
  itens: z.unknown().optional(),
});

function valorOuNulo(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) : NaN;
  return Number.isFinite(n) && n > 0 && n < 1_000_000_000 ? Math.round(n * 100) / 100 : null;
}

function dataOuNula(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? null;
  const br = m ? null : v.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const [ano, mes, dia] = m ? [m[1], m[2], m[3]] : br ? [br[3], br[2], br[1]] : [];
  if (!ano) return null;
  const d = new Date(`${ano}-${mes}-${dia}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === `${ano}-${mes}-${dia}` ? `${ano}-${mes}-${dia}` : null;
}

/**
 * A resposta do modelo, em texto. Tira cerca de ```json se vier, e qualquer
 * campo fora do formato vira vazio. Resposta que nem é JSON → tudo vazio.
 */
export function interpretarRespostaDaVisao(resposta: string): DadosDoDocumento {
  const corpo = resposta.replace(/^[\s\S]*?(\{[\s\S]*\})[\s\S]*$/, "$1");
  let bruto: unknown;
  try {
    bruto = JSON.parse(corpo);
  } catch {
    return { ...SEM_DADOS };
  }
  const lido = esquemaResposta.safeParse(bruto);
  if (!lido.success) return { ...SEM_DADOS };
  const itens = Array.isArray(lido.data.itens)
    ? lido.data.itens.filter((i): i is string => typeof i === "string" && i.trim().length > 0).map((i) => i.trim().slice(0, 120)).slice(0, 5)
    : [];
  return {
    fornecedor: lido.data.fornecedor ?? null,
    valor: valorOuNulo(lido.data.valor_total),
    data: dataOuNula(lido.data.data),
    numero: lido.data.numero ?? null,
    itens,
  };
}

/** O texto que vai para a transcrição da alimentação — é o que a equipe lê e corrige. */
export function resumoDoDocumento(dados: DadosDoDocumento, tipo: "foto" | "documento"): string {
  const partes = [
    dados.fornecedor ? `Fornecedor: ${dados.fornecedor}` : "Fornecedor: não encontrado",
    dados.valor !== null ? `Total: R$ ${dados.valor.toFixed(2).replace(".", ",")}` : "Total: não encontrado",
    dados.data ? `Data: ${dados.data.split("-").reverse().join("/")}` : "Data: não encontrada",
    dados.numero ? `Número: ${dados.numero}` : null,
    dados.itens.length ? `Itens: ${dados.itens.join("; ")}` : null,
  ].filter(Boolean);
  return `${tipo === "foto" ? "Lido da foto" : "Lido do PDF"} — ${partes.join(". ")}.`;
}

/** Texto extraído do PDF, limpo e no tamanho que a transcrição aceita (4.000). */
export function textoDoPdf(paginas: readonly string[]): string {
  return paginas
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 4000);
}

/** Do texto do PDF, só o que dá para afirmar: o maior "total" com R$, e uma data dd/mm/aaaa. */
export function dadosDoTextoDoPdf(texto: string): DadosDoDocumento {
  const totais = [...texto.matchAll(/total[^\n\d]{0,30}(?:R\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{2})/gi)].map((m) => valorOuNulo(m[1]));
  const valores = totais.filter((v): v is number => v !== null);
  const data = texto.match(/\b(\d{2}\/\d{2}\/\d{4})\b/)?.[1];
  return { ...SEM_DADOS, valor: valores.length ? Math.max(...valores) : null, data: data ? dataOuNula(data) : null };
}

/** De onde veio o texto da alimentação, para a equipe (`transcricao_origem`). */
export function origemDoTexto(origem: string): string {
  if (origem === "manual") return "Texto digitado ou corrigido na conferência.";
  if (origem === "pdf:texto") return "Texto tirado do próprio PDF.";
  if (origem === "whatsapp:legenda") return "Legenda que o produtor escreveu junto do arquivo.";
  if (origem.startsWith("groq-visao:")) return `Leitura automática da foto (${origem.slice("groq-visao:".length)}). Confira os números na foto.`;
  return `Transcrição automática (${origem.replace(/^groq:/, "")}).`;
}

/**
 * Junta o que se leu do documento à sugestão das regras (que rodaram sobre o
 * texto). O dado estruturado ganha: o total da nota vale mais que o primeiro
 * número que as regras acharem no texto.
 *
 * `textoBruto`: o texto é o PDF inteiro, cheio de números (CNPJ, quantidade,
 * preço unitário). Sem total encontrado, as regras sobre ele seriam palpite —
 * então valor e mês ficam em branco, com aviso.
 */
export function comDocumento(extracao: Extracao, dados: DadosDoDocumento, textoBruto: boolean): Extracao {
  const faltou = new Set(extracao.faltou);
  let { valor, competencia } = extracao;

  if (dados.valor !== null) valor = dados.valor;
  else if (textoBruto) valor = null;
  if (dados.data !== null) competencia = `${dados.data.slice(0, 7)}-01`;
  else if (textoBruto) competencia = null;

  if (valor === null) faltou.add("valor");
  else faltou.delete("valor");
  if (competencia === null) faltou.add("competencia");
  else faltou.delete("competencia");

  return {
    ...extracao,
    valor,
    competencia,
    faltou: extracao.faltou.concat(["valor", "competencia"]).filter((f, i, todos) => faltou.has(f) && todos.indexOf(f) === i),
    documento: { fornecedor: dados.fornecedor, numero: dados.numero, data: dados.data },
  };
}
