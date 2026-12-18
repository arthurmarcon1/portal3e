/**
 * Pendências do mês (0049): o que impede fechar. Puro — a lista vem de
 * `pendencias_do_mes()`; aqui só se agrupa e se diz onde resolver.
 */

export type TipoDePendencia = "sem_conta" | "sem_conta_bancaria" | "sem_subconta" | "sem_fornecedor" | "alimentacao_pendente";

export type Pendencia = {
  tipo: TipoDePendencia;
  id: string;
  descricao: string;
  valor: number | null;
  unidade: string | null;
  rubrica: string | null;
};

/** Na ordem em que a tela mostra: primeiro o que ainda nem é lançamento. */
export const GRUPOS_DE_PENDENCIA: { tipo: TipoDePendencia; titulo: string; explicacao: string }[] = [
  {
    tipo: "alimentacao_pendente",
    titulo: "Alimentação recebida e não conferida",
    explicacao: "Ainda não virou lançamento. Sem mês sugerido, pode ser deste mês.",
  },
  {
    tipo: "sem_conta",
    titulo: "Sem conta do plano",
    explicacao: "Veio da planilha sem conta: escolha a conta para ele entrar nos painéis. Já conta no saldo do banco.",
  },
  {
    tipo: "sem_subconta",
    titulo: "Sem subconta",
    explicacao: "Lançado numa conta que tem subcontas: falta escolher qual.",
  },
  {
    tipo: "sem_conta_bancaria",
    titulo: "Sem conta (banco ou caixa)",
    explicacao: "Sem ela, o saldo de fechamento da conta não bate com o extrato.",
  },
  {
    tipo: "sem_fornecedor",
    titulo: "Sem fornecedor",
    explicacao: "Quem recebeu ou pagou.",
  },
];

export function agruparPendencias(pendencias: readonly Pendencia[]) {
  return GRUPOS_DE_PENDENCIA.map((g) => ({ ...g, itens: pendencias.filter((p) => p.tipo === g.tipo) })).filter(
    (g) => g.itens.length > 0,
  );
}

/** Onde se resolve: a conferência da alimentação, ou a correção do lançamento. */
export function ondeResolver(p: Pick<Pendencia, "tipo" | "id">, volta: string): string {
  if (p.tipo === "alimentacao_pendente") return `/admin/alimentacoes/${p.id}`;
  return `/admin/alimentacoes/lancamentos/${p.id}?volta=${encodeURIComponent(volta)}`;
}

/** Um lançamento com mais de uma pendência conta uma vez só no total. */
export function quantasCoisas(pendencias: readonly Pendencia[]): number {
  return new Set(pendencias.map((p) => p.id)).size;
}
