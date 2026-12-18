/**
 * Valor em reais como se digita: "1.234,56", "1234,56", "1234.56", "R$ 50".
 * Ponto seguido de três números, sem vírgula, é milhar ("1.500" é mil e
 * quinhentos). O que não é número devolve nulo.
 */
export function lerReais(texto: string): number | null {
  const t = texto.replace(/R\$/i, "").replace(/\s/g, "");
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  const limpo = t.includes(",") || /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t;
  if (!/^-?\d*\.?\d*$/.test(limpo)) return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/** Para preencher o campo: 1234.5 → "1.234,50". */
export function escreverReais(valor: number): string {
  return valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
