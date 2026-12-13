import type { LancamentoDoEscopo } from "./resumo";

/**
 * Folha de pagamento e custo da empresa, a partir dos lançamentos do Conecta
 * vistos de fora da 3e. Puro, sem banco: o recorte (quem vê o quê) já veio de
 * `lancamentos_conecta_do_escopo()` — o produtor nem recebe o custo da empresa.
 *
 * A folha é separada em cinco rubricas (pedido do gerente, 2026-12-03, e
 * teste de 2026-12-06, docs/06): salários, INSS, FGTS, férias e 13º. Agrupa pela CHAVE da rubrica,
 * nunca pelo nome — o nome é texto de tela e pode mudar.
 */

/**
 * `base` diz contra o que a parte se mede no cartão: INSS e FGTS são alíquota
 * sobre os SALÁRIOS (20%, 8%) — é assim que o produtor confere a guia; as
 * outras partes são fatia da FOLHA inteira.
 */
export const PARTES_DA_FOLHA = [
  { chave: "folha_salarios", rotulo: "Salários", base: "folha" },
  { chave: "folha_inss", rotulo: "INSS", base: "salarios" },
  { chave: "folha_fgts", rotulo: "FGTS", base: "salarios" },
  { chave: "folha_ferias", rotulo: "Férias", base: "folha" },
  { chave: "folha_13", rotulo: "13º salário", base: "folha" },
] as const;

export type ParteDaFolha = (typeof PARTES_DA_FOLHA)[number]["chave"];
export type Partes = Record<ParteDaFolha, number>;

const CHAVES = new Set<string>(PARTES_DA_FOLHA.map((p) => p.chave));

export function ehFolha(l: LancamentoDoEscopo): l is LancamentoDoEscopo & { rubrica_chave: ParteDaFolha } {
  return l.custo_de === "propriedade" && CHAVES.has(l.rubrica_chave);
}

/**
 * Há folha nas cinco rubricas fixas? Cliente com plano de contas próprio
 * (roadmap Bica) lança a mão de obra no plano DELE ("Mão de obra ›
 * Salários", "Encargos Sociais"…), com outras chaves — o cartão não acha, e
 * esconder é melhor que mostrar zero. Mapear "Encargos Sociais" para INSS e
 * FGTS seria inventar regra (docs/06).
 */
export function temFolha(lancamentos: readonly LancamentoDoEscopo[]): boolean {
  return lancamentos.some(ehFolha);
}

/** Gasto no cliente (a propriedade). É o que os painéis de movimento somam. */
export const daPropriedade = (lancamentos: readonly LancamentoDoEscopo[]) =>
  lancamentos.filter((l) => l.custo_de === "propriedade");

/** Gasto da empresa para atender o cliente (0037). */
export const daEmpresa = (lancamentos: readonly LancamentoDoEscopo[]) =>
  lancamentos.filter((l) => l.custo_de === "empresa");

export type FolhaDoMes = { competencia: string; partes: Partes; total: number };

/**
 * A porcentagem que o cartão escreve ao lado de cada parte, já com o rótulo:
 * "20% dos salários" (INSS, FGTS) ou "45% da folha". `null` sem base.
 */
export function percentualDaParte(chave: ParteDaFolha, folha: Pick<FolhaDoMes, "partes" | "total">): string | null {
  const base = PARTES_DA_FOLHA.find((p) => p.chave === chave)!.base;
  const divisor = base === "salarios" ? folha.partes.folha_salarios : folha.total;
  if (divisor <= 0) return null;
  const valor = ((folha.partes[chave] / divisor) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return base === "salarios" ? `${valor}% dos salários` : `${valor}% da folha`;
}

function vazias(): Partes {
  return { folha_salarios: 0, folha_inss: 0, folha_fgts: 0, folha_ferias: 0, folha_13: 0 };
}

function somarPartes(lancamentos: readonly LancamentoDoEscopo[]): { partes: Partes; total: number } {
  const partes = vazias();
  let total = 0;
  for (const l of lancamentos) {
    if (!ehFolha(l)) continue;
    partes[l.rubrica_chave] = centavos(partes[l.rubrica_chave], l.valor);
    total = centavos(total, l.valor);
  }
  return { partes, total };
}

/** A folha de um mês, em cinco partes e no total. */
export function folhaDoMes(lancamentos: readonly LancamentoDoEscopo[], competencia: string): FolhaDoMes {
  return { competencia, ...somarPartes(lancamentos.filter((l) => l.competencia === competencia)) };
}

/**
 * Os últimos `quantos` meses COM folha, até `ate`, do mais antigo para o mais
 * novo. Mês sem folha não entra: uma janela fixa com colunas vazias só empurra
 * o dado para o canto (teste de 2026-12-06). O mês pedido entra sempre, mesmo
 * zerado — é o mês que o cartão conta.
 */
export function folhaPorMes(lancamentos: readonly LancamentoDoEscopo[], ate: string, quantos = 6): FolhaDoMes[] {
  const comFolha = new Set(lancamentos.filter((l) => ehFolha(l) && l.competencia <= ate).map((l) => l.competencia));
  comFolha.add(ate);
  return [...comFolha]
    .sort()
    .slice(-quantos)
    .map((competencia) => folhaDoMes(lancamentos, competencia));
}

export type FolhaDaPropriedade = { unidade_id: string | null; unidade_nome: string; partes: Partes; total: number };

/** A folha do mês por propriedade, da maior para a menor. */
export function folhaPorPropriedade(lancamentos: readonly LancamentoDoEscopo[], competencia: string): FolhaDaPropriedade[] {
  const grupos = new Map<string, LancamentoDoEscopo[]>();
  for (const l of lancamentos) {
    if (l.competencia !== competencia || !ehFolha(l)) continue;
    const chave = l.unidade_id ?? "";
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  return [...grupos.values()]
    .map((ls) => ({
      unidade_id: ls[0].unidade_id,
      unidade_nome: ls[0].unidade_nome ?? "Sem propriedade",
      ...somarPartes(ls),
    }))
    .sort((a, b) => b.total - a.total || a.unidade_nome.localeCompare(b.unidade_nome, "pt-BR"));
}

export type Soma = { rotulo: string; total: number; lancamentos: number };

/** Soma por um rótulo qualquer, da maior para a menor. */
function somarPor(lancamentos: readonly LancamentoDoEscopo[], rotulo: (l: LancamentoDoEscopo) => string): Soma[] {
  const mapa = new Map<string, Soma>();
  for (const l of lancamentos) {
    const r = rotulo(l);
    const atual = mapa.get(r) ?? { rotulo: r, total: 0, lancamentos: 0 };
    atual.total = centavos(atual.total, l.valor);
    atual.lancamentos += 1;
    mapa.set(r, atual);
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total || a.rotulo.localeCompare(b.rotulo, "pt-BR"));
}

/** Custo da empresa no mês: por propriedade atendida e por quem teve o custo. */
export function custosDaEmpresaNoMes(lancamentos: readonly LancamentoDoEscopo[], competencia: string) {
  const doMes = daEmpresa(lancamentos).filter((l) => l.competencia === competencia);
  return {
    total: doMes.reduce((s, l) => centavos(s, l.valor), 0),
    porPropriedade: somarPor(doMes, (l) => l.unidade_nome ?? "Sem propriedade"),
    porPessoa: somarPor(doMes, (l) => l.responsavel ?? "Não informado"),
    porRubrica: somarPor(doMes, (l) => l.rubrica),
  };
}

// Centavos inteiros, como em resumo.ts.
function centavos(a: number, b: number): number {
  return Math.round(a * 100 + b * 100) / 100;
}
