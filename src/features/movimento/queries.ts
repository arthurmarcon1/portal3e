import "server-only";

import { criarClienteServidor } from "@/lib/supabase/server";

export type Previsto = {
  id: string;
  vencimento: string;
  descricao: string;
  valor: number;
  sentido: "entrada" | "saida";
  status: "previsto" | "pago";
  pago_em: string | null;
  rubrica: string | null;
  fornecedor: string | null;
  unidade: string | null;
  conta_bancaria: string | null;
};

/** Previstos e pagos do contrato, sem os cancelados (0053). Empresa e interno, no escopo. */
export async function previstosDoContrato(contratoId: string): Promise<Previsto[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("previstos_do_contrato", { p_contrato: contratoId });
  if (error) throw new Error(error.message);
  return (data ?? []).map((p) => ({ ...p, valor: Number(p.valor) }) as Previsto);
}

/** Contas da natureza (pai) do plano próprio do cliente: para criar subconta. */
export async function contasDoPlano(contratoId: string): Promise<{ id: string; nome: string; natureza: string }[]> {
  const supabase = await criarClienteServidor();
  const { data: contrato } = await supabase.from("contratos").select("contratante_id").eq("id", contratoId).maybeSingle();
  if (!contrato) return [];
  const { data, error } = await supabase
    .from("rubricas")
    .select("id, nome, natureza")
    .eq("contratante_id", contrato.contratante_id)
    .is("pai_id", null)
    .eq("status", "ativo")
    .order("nome");
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({ id: r.id, nome: r.nome, natureza: String(r.natureza ?? "") }));
}

export type LancamentoRecente = {
  id: string;
  data: string | null;
  competencia: string;
  descricao: string;
  valor: number;
  tipo: string;
  origem: string;
  rubrica: string | null;
  natureza: string | null;
  sentido: string | null;
  fornecedor: string | null;
};

/** Os últimos lançamentos do contrato (equipe interna), para abrir e corrigir. */
export async function lancamentosRecentes(contratoId: string, limite = 15): Promise<LancamentoRecente[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("lancamentos_conecta")
    .select("id, data, competencia, descricao, valor, tipo, origem, sentido, rubricas(nome, natureza), fornecedores(nome)")
    .eq("contrato_id", contratoId)
    .order("competencia", { ascending: false })
    .order("data", { ascending: false, nullsFirst: false })
    .order("criado_em", { ascending: false })
    .limit(limite);
  if (error) throw new Error(error.message);
  return (data ?? []).map((l) => ({
    id: l.id,
    data: l.data,
    competencia: l.competencia,
    descricao: l.descricao,
    valor: Number(l.valor),
    tipo: l.tipo,
    origem: l.origem,
    sentido: l.sentido,
    rubrica: l.rubricas?.nome ?? null,
    natureza: l.rubricas?.natureza ? String(l.rubricas.natureza) : null,
    fornecedor: l.fornecedores?.nome ?? null,
  }));
}
