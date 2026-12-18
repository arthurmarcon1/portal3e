/**
 * Contas a pagar e a receber (0053), puro. "Pagamento pendente" é previsto
 * com vencimento até hoje: venceu e ninguém registrou o pagamento.
 */
export type ItemPrevisto = {
  vencimento: string;
  valor: number;
  sentido: "entrada" | "saida";
  status: "previsto" | "pago" | "cancelado";
};

export type SituacaoDoPrevisto = "vencido" | "vence_hoje" | "a_vencer" | "pago" | "cancelado";

export function situacaoDoPrevisto(p: ItemPrevisto, hoje: string): SituacaoDoPrevisto {
  if (p.status !== "previsto") return p.status;
  if (p.vencimento < hoje) return "vencido";
  if (p.vencimento === hoje) return "vence_hoje";
  return "a_vencer";
}

export function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export type ResumoDosPrevistos = {
  pagarVencido: number;
  receberVencido: number;
  pagar30: number;
  receber30: number;
  qtdVencidos: number;
  /** Entradas menos saídas em aberto, de hoje a 30 dias (sem os vencidos). */
  saldo30: number;
};

export function resumirPrevistos(itens: readonly ItemPrevisto[], hoje: string): ResumoDosPrevistos {
  const limite = somarDias(hoje, 30);
  const r: ResumoDosPrevistos = { pagarVencido: 0, receberVencido: 0, pagar30: 0, receber30: 0, qtdVencidos: 0, saldo30: 0 };
  for (const p of itens) {
    if (p.status !== "previsto") continue;
    if (p.vencimento < hoje) {
      r.qtdVencidos += 1;
      if (p.sentido === "saida") r.pagarVencido += p.valor;
      else r.receberVencido += p.valor;
    } else if (p.vencimento <= limite) {
      if (p.sentido === "saida") r.pagar30 += p.valor;
      else r.receber30 += p.valor;
    }
  }
  r.saldo30 = Math.round((r.receber30 - r.pagar30) * 100) / 100;
  return r;
}

// ---- Lista por prazo e mês a mês ----

export type GrupoDePrazo = "vencidos" | "semana" | "mes" | "depois";
export const ROTULO_DO_PRAZO: Record<GrupoDePrazo, string> = {
  vencidos: "Vencidos, sem pagamento registrado",
  semana: "Hoje e próximos 7 dias",
  mes: "Até 30 dias",
  depois: "Mais adiante",
};

/** Agrupa o que está em aberto pelo prazo, na ordem em que se resolve. Grupo vazio não vem. */
export function agruparPorPrazo<T extends ItemPrevisto>(itens: readonly T[], hoje: string): { grupo: GrupoDePrazo; itens: T[] }[] {
  const semana = somarDias(hoje, 7);
  const mes = somarDias(hoje, 30);
  const de = (p: T): GrupoDePrazo => (p.vencimento < hoje ? "vencidos" : p.vencimento <= semana ? "semana" : p.vencimento <= mes ? "mes" : "depois");
  return (["vencidos", "semana", "mes", "depois"] as const)
    .map((grupo) => ({ grupo, itens: itens.filter((p) => de(p) === grupo) }))
    .filter((g) => g.itens.length > 0);
}

export type MesPrevisto = { mes: string; pagar: number; receber: number };

/** A pagar e a receber por mês de vencimento, de `hoje` em diante, `quantos` meses seguidos. O vencido fica de fora. */
export function previstosPorMes(itens: readonly ItemPrevisto[], hoje: string, quantos = 6): MesPrevisto[] {
  const [ano, m] = hoje.split("-").map(Number);
  const meses = Array.from({ length: quantos }, (_, i) => {
    const d = new Date(Date.UTC(ano, m - 1 + i, 1));
    return { mes: d.toISOString().slice(0, 10), pagar: 0, receber: 0 };
  });
  const porMes = new Map(meses.map((x) => [x.mes.slice(0, 7), x]));
  for (const p of itens) {
    if (p.status !== "previsto" || p.vencimento < hoje) continue;
    const x = porMes.get(p.vencimento.slice(0, 7));
    if (!x) continue;
    if (p.sentido === "saida") x.pagar += p.valor;
    else x.receber += p.valor;
  }
  return meses;
}
