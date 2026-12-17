import { balanco, type Balanco, type LancamentoDoEscopo } from "./resumo";

/**
 * A visão de um contrato do Conecta para quem fecha o mês do cliente: o ano
 * inteiro, as contas, a profundidade do plano e uma propriedade contra a
 * outra. Puro, sem banco — o recorte de quem vê o quê já veio de
 * `lancamentos_conecta_do_escopo()` (0033). Só arranja o que já existe:
 * nenhuma regra de cálculo nova (entrada e saída continuam pela natureza da
 * rubrica, 0038).
 */

export type MesDoAno = Balanco & { competencia: string; lancamentos: number };

/**
 * Os doze meses de um ano, de janeiro a dezembro, com entrada, saída e
 * resultado de cada um, e o acumulado. Mês sem lançamento vem com
 * `lancamentos: 0` — a tela mostra o vazio em vez de esconder o mês: na
 * pecuária a receita cai em três ou quatro meses, e é o ano inteiro que diz
 * se a fazenda deu resultado.
 */
export function linhaDoAno(lancamentos: readonly LancamentoDoEscopo[], ano: number): { meses: MesDoAno[]; ano: Balanco & { lancamentos: number } } {
  const meses = Array.from({ length: 12 }, (_, i) => {
    const competencia = `${ano}-${String(i + 1).padStart(2, "0")}-01`;
    const doMes = lancamentos.filter((l) => l.competencia === competencia);
    return { competencia, lancamentos: doMes.length, ...balanco(doMes) };
  });
  const doAno = lancamentos.filter((l) => l.competencia.startsWith(`${ano}-`));
  return { meses, ano: { lancamentos: doAno.length, ...balanco(doAno) } };
}

/** Anos com lançamento, do mais recente para o mais antigo. */
export function anosComLancamento(lancamentos: readonly LancamentoDoEscopo[]): number[] {
  return [...new Set(lancamentos.map((l) => Number(l.competencia.slice(0, 4))))].sort((a, b) => b - a);
}

/** `?mes=` da URL só vale se for uma competência (`YYYY-MM-01`); o resto cai no padrão. */
export function mesDaBusca(mes: string | undefined): string | undefined {
  return mes && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(mes) ? mes : undefined;
}
