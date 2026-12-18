import "server-only";

import { criarClienteServidor } from "@/lib/supabase/server";

import type { EstadoDoBanco, Mapeamento } from "./mapeamento";
import { esquemaMapeamento } from "./schemas";

/**
 * Leituras da importação (0052), sempre com o client do usuário: a RLS e as
 * funções do banco decidem o que aparece.
 */

export type ContratoParaImportar = {
  id: string;
  numero: string;
  contratanteId: string;
  unidades: { id: string; nome: string }[];
};
export type ClienteParaImportar = { id: string; nome: string; contratos: ContratoParaImportar[] };

/** Clientes com contrato ativo no escopo, e as unidades (propriedades) de cada contrato. */
export async function clientesParaImportar(): Promise<ClienteParaImportar[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("contratos")
    .select("id, numero, contratante_id, contratantes(id, nome), contrato_unidades(unidades(id, nome))")
    .eq("status", "ativo")
    .order("numero");
  if (error) throw new Error(error.message);
  const porCliente = new Map<string, ClienteParaImportar>();
  for (const c of data ?? []) {
    if (!c.contratantes) continue;
    const cliente = porCliente.get(c.contratante_id) ?? { id: c.contratantes.id, nome: c.contratantes.nome, contratos: [] };
    cliente.contratos.push({
      id: c.id,
      numero: c.numero,
      contratanteId: c.contratante_id,
      unidades: (c.contrato_unidades ?? [])
        .flatMap((cu) => (cu.unidades ? [{ id: cu.unidades.id, nome: cu.unidades.nome }] : []))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    });
    porCliente.set(c.contratante_id, cliente);
  }
  return [...porCliente.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export type MapeamentoSalvo = { id: string; contratanteId: string; nome: string; mapeamento: Mapeamento; atualizadoEm: string };

/** Mapeamentos salvos, o mais recente primeiro. Um mapeamento que não passa no esquema não aparece. */
export async function mapeamentosSalvos(contratanteId?: string): Promise<MapeamentoSalvo[]> {
  const supabase = await criarClienteServidor();
  let consulta = supabase
    .from("mapeamentos_de_importacao")
    .select("id, contratante_id, nome, mapeamento, atualizado_em")
    .eq("status", "ativo")
    .order("atualizado_em", { ascending: false });
  if (contratanteId) consulta = consulta.eq("contratante_id", contratanteId);
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return (data ?? []).flatMap((m) => {
    const lido = esquemaMapeamento.safeParse(m.mapeamento);
    return lido.success ? [{ id: m.id, contratanteId: m.contratante_id, nome: m.nome, mapeamento: lido.data, atualizadoEm: m.atualizado_em }] : [];
  });
}

/** O contrato (com cliente e unidades), se o usuário o enxerga. */
export async function contratoParaImportar(contratoId: string) {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("contratos")
    .select("id, numero, contratante_id, contratantes(nome), contrato_unidades(unidades(id, nome))")
    .eq("id", contratoId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    id: data.id,
    numero: data.numero,
    contratanteId: data.contratante_id,
    cliente: data.contratantes?.nome ?? "—",
    unidades: (data.contrato_unidades ?? []).flatMap((cu) => (cu.unidades ? [{ id: cu.unidades.id, nome: cu.unidades.nome }] : [])),
  };
}

type EstadoBruto = {
  rubricas: { chave: string; natureza: "receita" | "despesa"; pai: string | null }[];
  fornecedores: string[];
  contas: string[];
  chaves: string[];
  meses_fechados: string[];
  unidades: string[];
};

/** O que a pré-visualização precisa do banco. A função checa `importacao:criar` e o escopo. */
export async function estadoParaImportacao(contratoId: string): Promise<EstadoDoBanco> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("estado_para_importacao", { p_contrato: contratoId });
  if (error) {
    if (error.code === "42501") throw new ErroSemAcesso();
    throw new Error(`${error.code} ${error.message}`);
  }
  const e = data as unknown as EstadoBruto;
  return {
    rubricas: e.rubricas ?? [],
    fornecedores: e.fornecedores ?? [],
    contas: e.contas ?? [],
    chaves: e.chaves ?? [],
    mesesFechados: e.meses_fechados ?? [],
    unidades: e.unidades ?? [],
  };
}

export class ErroSemAcesso extends Error {
  constructor() {
    super("Você não pode importar lançamentos neste contrato.");
  }
}
