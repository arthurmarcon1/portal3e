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

// ---------------------------------------------------------------------
// Saldo das contas (0047)
// ---------------------------------------------------------------------

/** Uma linha de `contas_do_contrato()`: conta e mês. */
export type MovimentoDaConta = {
  conta_id: string;
  conta: string;
  /** `YYYY-MM-01`. */
  competencia: string;
  /** O informado (planilha, extrato), quando há. */
  saldo_abertura: number | null;
  entradas: number;
  saidas: number;
  transferencias_entrada: number;
  transferencias_saida: number;
};

/** Os campos que a função devolve — e só eles. O teste de integração compara com isto. */
export const CAMPOS_DAS_CONTAS = [
  "conta_id",
  "conta",
  "competencia",
  "saldo_abertura",
  "entradas",
  "saidas",
  "transferencias_entrada",
  "transferencias_saida",
] as const satisfies readonly (keyof MovimentoDaConta)[];

export type SaldoDaConta = {
  conta_id: string;
  conta: string;
  /** Nulo quando não há saldo informado neste mês nem em nenhum antes. */
  abertura: number | null;
  /** A abertura veio informada; falso = carregada do fechamento do mês anterior. */
  aberturaInformada: boolean;
  entradas: number;
  saidas: number;
  /** Transferências que entraram − as que saíram. */
  transferencias: number;
  /** abertura + entradas − saídas + transferências. Nulo sem abertura. */
  fechamento: number | null;
};

/**
 * O saldo de cada conta no mês: abertura e fechamento. A abertura é a
 * informada; mês sem saldo informado abre com o fechamento do anterior. O
 * fechamento é abertura + entradas − saídas ± transferências — a conta que a
 * planilha faz de um mês para o outro, sem regra nova.
 */
export function saldosDoMes(linhas: readonly MovimentoDaConta[], mes: string): SaldoDaConta[] {
  const porConta = new Map<string, MovimentoDaConta[]>();
  for (const l of linhas) porConta.set(l.conta_id, [...(porConta.get(l.conta_id) ?? []), l]);

  const saldos: SaldoDaConta[] = [];
  for (const [conta_id, meses] of porConta) {
    const ordenados = [...meses].sort((a, b) => a.competencia.localeCompare(b.competencia));
    let anterior: number | null = null;
    let doMes: SaldoDaConta | null = null;
    for (const m of ordenados) {
      if (m.competencia > mes) break;
      const informada = m.saldo_abertura !== null;
      const abertura: number | null = informada ? Number(m.saldo_abertura) : anterior;
      const transferencias = centavos(Number(m.transferencias_entrada) - Number(m.transferencias_saida));
      const fechamento: number | null =
        abertura === null ? null : centavos(abertura + Number(m.entradas) - Number(m.saidas) + transferencias);
      anterior = fechamento;
      if (m.competencia === mes) {
        doMes = {
          conta_id,
          conta: m.conta,
          abertura,
          aberturaInformada: informada,
          entradas: Number(m.entradas),
          saidas: Number(m.saidas),
          transferencias,
          fechamento,
        };
      }
    }
    // Conta sem linha no mês, mas com saldo antes: ficou parada — abre e
    // fecha com o que tinha.
    doMes ??= anterior === null ? null : {
      conta_id,
      conta: ordenados[0].conta,
      abertura: anterior,
      aberturaInformada: false,
      entradas: 0,
      saidas: 0,
      transferencias: 0,
      fechamento: anterior,
    };
    if (doMes) saldos.push(doMes);
  }
  return saldos.sort((a, b) => a.conta.localeCompare(b.conta, "pt-BR"));
}

function centavos(v: number): number {
  return Math.round(v * 100) / 100;
}
