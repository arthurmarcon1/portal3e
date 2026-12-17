/**
 * Sugestão de conta pelo histórico do fornecedor (0048). Puro: o banco já
 * contou (`sugestoes_por_fornecedor()`); aqui só se acha o fornecedor
 * digitado e se confere que a rubrica ainda está no plano do contrato.
 */

export type HistoricoDoFornecedor = { fornecedor: string; rubrica_id: string; vezes: number; de: number };

export type Sugestao = { rubrica_id: string; rubrica: string; vezes: number; de: number };

/** O mesmo que o banco faz no cadastro (0039): sem diferença de caixa nem de espaço. */
export function chaveDoFornecedor(nome: string): string {
  return nome.trim().replace(/\s+/g, " ").toLowerCase();
}

export function sugestaoDoFornecedor(
  historico: readonly HistoricoDoFornecedor[],
  digitado: string,
  plano: readonly { id: string; nome: string }[],
): Sugestao | null {
  const chave = chaveDoFornecedor(digitado);
  if (!chave) return null;
  const h = historico.find((x) => chaveDoFornecedor(x.fornecedor) === chave);
  // Rubrica que saiu do plano (inativa) não é sugerida.
  const rubrica = h && plano.find((r) => r.id === h.rubrica_id);
  return h && rubrica ? { rubrica_id: h.rubrica_id, rubrica: rubrica.nome, vezes: h.vezes, de: h.de } : null;
}

/** "11 dos últimos 11 lançamentos", "o único lançamento". */
export function frequencia(s: Pick<Sugestao, "vezes" | "de">): string {
  if (s.de === 1) return "no único lançamento dele";
  return `em ${s.vezes} dos últimos ${s.de} lançamentos dele`;
}
