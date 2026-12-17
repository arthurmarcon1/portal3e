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
      "id, contrato_id, tipo, descricao, valor, competencia, data, rubrica_id, conta_bancaria_id, contratos(numero), unidades(nome), rubricas(natureza), fornecedores(nome)",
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
    natureza: data.rubricas?.natureza ?? null,
    fornecedor: data.fornecedores?.nome ?? null,
    conta_bancaria_id: data.conta_bancaria_id,
  };
}
