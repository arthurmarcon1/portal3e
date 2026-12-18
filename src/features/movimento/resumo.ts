/**
 * Contas a pagar e a receber (0053), puro. "Pagamento pendente" é previsto
 * com vencimento até hoje: venceu e ninguém registrou o pagamento.
 */
export type ItemPrevisto = {
  vencimento: string;
  valor: number;
  sentido: "entrada" | "saida";
  status: "previsto" | "pago";
};

export type SituacaoDoPrevisto = "vencido" | "vence_hoje" | "a_vencer" | "pago";

export function situacaoDoPrevisto(p: ItemPrevisto, hoje: string): SituacaoDoPrevisto {
  if (p.status === "pago") return "pago";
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
