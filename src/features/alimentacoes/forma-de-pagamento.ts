import type { Database } from "@/lib/supabase/types";

/**
 * Forma de pagamento do lançamento (0041): lista fechada, porque o texto
 * livre da planilha derivou (PIX/Pix/pix, cheque com o número junto).
 */
export type FormaDePagamento = Database["public"]["Enums"]["forma_pagamento"];

export const FORMAS_DE_PAGAMENTO: readonly { valor: FormaDePagamento; rotulo: string }[] = [
  { valor: "pix", rotulo: "Pix" },
  { valor: "ted", rotulo: "TED" },
  { valor: "cartao", rotulo: "Cartão" },
  { valor: "boleto", rotulo: "Boleto" },
  { valor: "dinheiro", rotulo: "Dinheiro" },
  { valor: "cheque", rotulo: "Cheque" },
  { valor: "bankline", rotulo: "Bankline" },
  { valor: "saque", rotulo: "Saque" },
];

export const rotuloDaForma = (forma: FormaDePagamento) =>
  FORMAS_DE_PAGAMENTO.find((f) => f.valor === forma)?.rotulo ?? forma;

export type FormaNormalizada = { forma: FormaDePagamento; chequeNumero: string | null };

const semAcento = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/**
 * Lê o texto livre da planilha. `null` quando não reconhece: quem chama
 * decide (a importação lista para conferência — nunca chuta).
 *
 * "PIX" → pix · "cheque nº 0028" → cheque + "0028" · "Cartão" → cartao.
 */
export function normalizarFormaDePagamento(texto: string | null | undefined): FormaNormalizada | null {
  if (!texto) return null;
  const t = semAcento(texto);
  if (!t) return null;

  if (/^(cheque|ch\b|chq\b)/.test(t)) {
    // O número vem depois de "nº", "n°", "no", "n." ou direto: pega a última sequência de dígitos.
    const numeros = t.match(/\d+/g);
    return { forma: "cheque", chequeNumero: numeros ? numeros[numeros.length - 1] : null };
  }

  const direto: Record<string, FormaDePagamento> = {
    pix: "pix",
    ted: "ted",
    doc: "ted",
    transferencia: "ted",
    cartao: "cartao",
    "cartao de credito": "cartao",
    "cartao de debito": "cartao",
    credito: "cartao",
    debito: "cartao",
    boleto: "boleto",
    dinheiro: "dinheiro",
    especie: "dinheiro",
    bankline: "bankline",
    "bank line": "bankline",
    saque: "saque",
  };
  return direto[t] ? { forma: direto[t], chequeNumero: null } : null;
}
