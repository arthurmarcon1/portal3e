import "server-only";

import { lerEmPaginas } from "@/lib/supabase/em-paginas";
import { criarClienteServidor } from "@/lib/supabase/server";

import type { Pendencia, TipoDePendencia } from "./pendencias";

/**
 * Leituras da tela de fechamento do mês (equipe interna, /admin). Client do
 * usuário: a RLS de interno com `alimentacoes` decide o que aparece.
 */

export type ContratoDoConecta = { id: string; numero: string; cliente: string };

/** Contratos ativos com algum lançamento no Conecta. */
export async function contratosComLancamento(): Promise<ContratoDoConecta[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("contratos")
    .select("id, numero, contratantes(nome), lancamentos_conecta(count)")
    .eq("status", "ativo")
    .order("numero");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((c) => (c.lancamentos_conecta?.[0]?.count ?? 0) > 0)
    .map((c) => ({ id: c.id, numero: c.numero, cliente: c.contratantes?.nome ?? "—" }));
}

/** Meses com lançamento no contrato, do mais recente para o mais antigo. */
export async function mesesDoContrato(contrato: string): Promise<string[]> {
  const supabase = await criarClienteServidor();
  const linhas = await lerEmPaginas((de, ate) =>
    supabase.from("lancamentos_conecta").select("competencia, id").eq("contrato_id", contrato).order("competencia").order("id").range(de, ate),
  );
  return [...new Set(linhas.map((l) => l.competencia))].sort((a, b) => b.localeCompare(a));
}

export async function pendenciasDoMes(contrato: string, mes: string): Promise<Pendencia[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("pendencias_do_mes", { p_contrato: contrato, p_competencia: mes });
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({
    tipo: p.tipo as TipoDePendencia,
    id: p.id,
    descricao: p.descricao,
    valor: p.valor === null ? null : Number(p.valor),
    unidade: p.unidade,
    rubrica: p.rubrica,
  }));
}

export type LancamentoParaCorrigir = {
  id: string;
  contrato_id: string;
  contrato_numero: string;
  tipo: string;
  descricao: string;
  valor: number;
  competencia: string;
  data: string | null;
  unidade: string | null;
  rubrica_id: string | null;
  natureza: string | null;
  fornecedor: string | null;
  conta_bancaria_id: string | null;
};

export async function lancamentoParaCorrigir(id: string): Promise<LancamentoParaCorrigir | null> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("lancamentos_conecta")
    .select(
      "id, contrato_id, tipo, sentido, descricao, valor, competencia, data, rubrica_id, conta_bancaria_id, contratos(numero), unidades(nome), rubricas(natureza), fornecedores(nome)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    id: data.id,
    contrato_id: data.contrato_id,
    contrato_numero: data.contratos?.numero ?? "—",
    tipo: data.tipo,
    descricao: data.descricao,
    valor: Number(data.valor),
    competencia: data.competencia,
    data: data.data,
    unidade: data.unidades?.nome ?? null,
    rubrica_id: data.rubrica_id,
    // O pendente importado sem conta (0052) não tem rubrica: o lado vem do `sentido`.
    natureza: data.rubricas?.natureza ?? (data.sentido === "entrada" ? "receita" : data.sentido === "saida" ? "despesa" : null),
    fornecedor: data.fornecedores?.nome ?? null,
    conta_bancaria_id: data.conta_bancaria_id,
  };
}

// ---------------------------------------------------------------------
// Fechamento (0050)
// ---------------------------------------------------------------------

export type SaldoParaFechar = {
  conta_id: string;
  conta: string;
  abertura: number | null;
  aberturaInformada: boolean;
  entradas: number;
  saidas: number;
  transferencias: number;
  calculado: number | null;
  /** Abertura informada do mês seguinte: sugestão do saldo do extrato. */
  seguinte: number | null;
};

const numero = (v: number | null) => (v === null ? null : Number(v));

export async function saldosParaFechar(contrato: string, mes: string): Promise<SaldoParaFechar[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("saldos_para_fechar", { p_contrato: contrato, p_competencia: mes });
  if (error) throw new Error(error.message);
  return (data ?? []).map((s) => ({
    conta_id: s.conta_id,
    conta: s.conta,
    abertura: numero(s.saldo_abertura),
    aberturaInformada: s.abertura_informada,
    entradas: Number(s.entradas),
    saidas: Number(s.saidas),
    transferencias: Number(s.transferencias),
    calculado: numero(s.saldo_calculado),
    seguinte: numero(s.saldo_seguinte),
  }));
}

export type FechamentoDoMes = {
  id: string;
  fechadoPor: string;
  fechadoEm: string;
  reabertoPor: string | null;
  reabertoEm: string | null;
  motivo: string | null;
  saldos: { conta: string; calculado: number; extrato: number }[];
};

/** Fechamentos do mês, o vigente primeiro; os reabertos ficam como histórico. */
export async function fechamentosDoMes(contrato: string, mes: string): Promise<FechamentoDoMes[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("fechamentos_de_mes")
    .select(
      "id, fechado_em, reaberto_em, motivo_reabertura, fechou:fechado_por(nome), reabriu:reaberto_por(nome), fechamento_saldos(saldo_calculado, saldo_extrato, contas_bancarias(nome))",
    )
    .eq("contrato_id", contrato)
    .eq("competencia", mes)
    .order("fechado_em", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((f) => ({
      id: f.id,
      fechadoPor: f.fechou?.nome ?? "—",
      fechadoEm: f.fechado_em,
      reabertoPor: f.reabriu?.nome ?? null,
      reabertoEm: f.reaberto_em,
      motivo: f.motivo_reabertura,
      saldos: (f.fechamento_saldos ?? [])
        .map((s) => ({ conta: s.contas_bancarias?.nome ?? "—", calculado: Number(s.saldo_calculado), extrato: Number(s.saldo_extrato) }))
        .sort((a, b) => a.conta.localeCompare(b.conta, "pt-BR")),
    }))
    .sort((a, b) => Number(a.reabertoEm !== null) - Number(b.reabertoEm !== null));
}
