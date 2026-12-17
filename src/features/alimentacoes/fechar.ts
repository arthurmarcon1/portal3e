/**
 * Contas da tela de fechamento do mês (0050), puras — a mesma regra que
 * `fechar_mes()` aplica no banco, para a tela dizer antes do clique por que o
 * mês ainda não fecha.
 */

/**
 * Valor digitado em reais, do jeito que vem do extrato: "42.627,44",
 * "-65.776,03", "R$ 1.027,82", "150000", "132.29". Ponto seguido de 3
 * dígitos é milhar; vírgula é decimal. Vazio ou ilegível: `null`.
 */
export function lerReais(texto: string): number | null {
  const limpo = texto.replace(/R\$|\s/g, "").replace(/[−–]/g, "-");
  if (!limpo) return null;
  let normal: string;
  if (limpo.includes(",")) normal = limpo.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(limpo)) normal = limpo.replace(/\./g, "");
  else normal = limpo;
  if (!/^-?\d+(\.\d{1,2})?$/.test(normal)) return null;
  return Math.round(Number(normal) * 100) / 100;
}

/** Extrato menos calculado, em centavos inteiros (sem ruído de ponto flutuante). */
export function diferenca(calculado: number, extrato: number): number {
  return Math.round(extrato * 100) - Math.round(calculado * 100);
}

export type ContaNoFechamento = { conta: string; calculado: number | null; extrato: number | null };

/** Por que o mês não fecha, na ordem em que a pessoa resolve; vazio = fecha. */
export function motivosParaNaoFechar(pendencias: number, contas: readonly ContaNoFechamento[]): string[] {
  const motivos: string[] = [];
  if (pendencias > 0) motivos.push(pendencias === 1 ? "Há 1 pendência no mês." : `Há ${pendencias} pendências no mês.`);
  for (const c of contas) {
    if (c.calculado === null) motivos.push(`${c.conta}: sem saldo de abertura informado, não há saldo calculado.`);
    else if (c.extrato === null) motivos.push(`${c.conta}: falta o saldo do extrato.`);
    else if (diferenca(c.calculado, c.extrato) !== 0) motivos.push(`${c.conta}: o extrato não bate com o calculado.`);
  }
  return motivos;
}
