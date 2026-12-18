import "server-only";

import { opcoesDeConferencia } from "@/features/alimentacoes/queries";
import type { HistoricoDoFornecedor } from "@/features/alimentacoes/sugestao";
import { lerEmPaginas } from "@/lib/supabase/em-paginas";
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

// ---------------------------------------------------------------------
// Equipe interna (RLS de interno com alimentacoes:ver, no escopo)
// ---------------------------------------------------------------------

export type ContratoDoConecta = { id: string; numero: string; cliente: string; emUso: boolean };

/**
 * Contratos ativos do escopo, os que já têm movimento no Conecta primeiro (do
 * mais usado ao menos). Os outros ficam no fim: é por ali que se começa um cliente.
 */
export async function contratosDoConecta(): Promise<ContratoDoConecta[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("contratos")
    .select("id, numero, contratantes(nome), lancamentos_conecta(count), previstos_conecta(count), alimentacoes(count)")
    .eq("status", "ativo")
    .order("numero");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((c) => {
      const uso = (c.lancamentos_conecta[0]?.count ?? 0) + (c.previstos_conecta[0]?.count ?? 0) + (c.alimentacoes[0]?.count ?? 0);
      return { id: c.id, numero: c.numero, cliente: c.contratantes?.nome ?? "—", emUso: uso > 0, uso };
    })
    .sort((a, b) => b.uso - a.uso || a.cliente.localeCompare(b.cliente, "pt-BR"))
    .map(({ id, numero, cliente, emUso }) => ({ id, numero, cliente, emUso }));
}

export type OpcaoDeConta = { id: string; nome: string; natureza?: string };
export type OpcoesDoContrato = {
  rubricas: OpcaoDeConta[];
  unidades: { id: string; nome: string }[];
  fornecedores: string[];
  contas: { id: string; nome: string }[];
  historico: HistoricoDoFornecedor[];
};

export async function carregarOpcoesDoContrato(contratoId: string): Promise<OpcoesDoContrato> {
  const { rubricas, ...resto } = await opcoesDeConferencia(contratoId);
  return { ...resto, rubricas: rubricas.map(({ id, nome, natureza }) => ({ id, nome, natureza })) };
}

/** O previsto com os ids, para editar — só a equipe lê a tabela. */
export type PrevistoDaEquipe = Omit<Previsto, "status"> & {
  status: "previsto" | "pago" | "cancelado";
  contrato_id: string;
  cliente: string;
  rubrica_id: string | null;
  unidade_id: string | null;
  conta_bancaria_id: string | null;
  forma: string | null;
  lancamento_id: string | null;
  motivo: string | null;
  parcela: number | null;
  parcelas: number | null;
};

const COLUNAS_DO_PREVISTO = `id, contrato_id, vencimento, descricao, valor, sentido, status, pago_em, rubrica_id, unidade_id,
  conta_bancaria_id, forma_pagamento, lancamento_id, motivo_cancelamento, parcela, parcelas,
  contratos(contratantes(nome)), rubricas(nome, pai:pai_id(nome)), fornecedores(nome), unidades(nome), contas_bancarias(nome)` as const;

/** Previstos do escopo num status: em aberto, do vencimento mais antigo; pagos e cancelados, dos mais recentes. */
export async function previstosDaEquipe(
  status: PrevistoDaEquipe["status"],
  contratoId?: string,
): Promise<PrevistoDaEquipe[]> {
  const supabase = await criarClienteServidor();
  const abertos = status === "previsto";
  const consulta = (de: number, ate: number) => {
    let q = supabase.from("previstos_conecta").select(COLUNAS_DO_PREVISTO).eq("status", status);
    if (contratoId) q = q.eq("contrato_id", contratoId);
    return q.order("vencimento", { ascending: abertos }).order("id").range(de, ate);
  };
  // Em aberto vem inteiro (o resumo soma tudo); o histórico, só o recente.
  const linhas = abertos ? await lerEmPaginas(consulta) : await primeiraPagina(consulta(0, 99));
  return linhas.map((p) => ({
    id: p.id,
    contrato_id: p.contrato_id,
    cliente: p.contratos?.contratantes?.nome ?? "—",
    vencimento: p.vencimento,
    descricao: p.descricao,
    valor: Number(p.valor),
    sentido: p.sentido as Previsto["sentido"],
    status: p.status as PrevistoDaEquipe["status"],
    pago_em: p.pago_em,
    rubrica_id: p.rubrica_id,
    rubrica: p.rubricas ? `${nomeDoPai(p.rubricas.pai)}${p.rubricas.nome}` : null,
    fornecedor: p.fornecedores?.nome ?? null,
    unidade_id: p.unidade_id,
    unidade: p.unidades?.nome ?? null,
    conta_bancaria_id: p.conta_bancaria_id,
    conta_bancaria: p.contas_bancarias?.nome ?? null,
    forma: p.forma_pagamento,
    lancamento_id: p.lancamento_id,
    motivo: p.motivo_cancelamento,
    parcela: p.parcela,
    parcelas: p.parcelas,
  }));
}

/** O embed da conta de cima vem objeto ou lista, conforme a relação inferida. */
function nomeDoPai(pai: unknown): string {
  const um = (Array.isArray(pai) ? pai[0] : pai) as { nome?: string } | null | undefined;
  return um?.nome ? `${um.nome} › ` : "";
}

async function primeiraPagina<T>(consulta: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await consulta;
  if (error) throw new Error(error.message);
  return data ?? [];
}

// ---- Lançamentos ----

export type FiltroDeLancamentos = { contrato?: string; mes?: string; lado?: string; busca?: string; pagina: number };
export const LANCAMENTOS_POR_PAGINA = 50;

export async function buscarLancamentos(filtro: FiltroDeLancamentos) {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("buscar_lancamentos", {
    p_contrato: filtro.contrato,
    p_mes: filtro.mes,
    p_lado: filtro.lado,
    p_busca: filtro.busca,
    p_limite: LANCAMENTOS_POR_PAGINA,
    p_pular: (filtro.pagina - 1) * LANCAMENTOS_POR_PAGINA,
  });
  if (error) throw new Error(error.message);
  const linhas = (data ?? []).map((l) => ({ ...l, valor: Number(l.valor) }));
  return {
    linhas,
    total: Number(linhas[0]?.total_linhas ?? 0),
    entradas: Number(linhas[0]?.total_entradas ?? 0),
    saidas: Number(linhas[0]?.total_saidas ?? 0),
  };
}

export type LancamentoExcluido = {
  id: string;
  descricao: string;
  valor: number;
  data: string | null;
  competencia: string;
  motivo: string;
  excluido_em: string;
  excluido_por: string;
  cliente: string;
};

export async function lancamentosExcluidos(contratoId?: string): Promise<LancamentoExcluido[]> {
  const supabase = await criarClienteServidor();
  let q = supabase
    .from("lancamentos_excluidos")
    .select("id, descricao, valor, data, competencia, motivo, excluido_em, usuarios!lancamentos_excluidos_excluido_por_fk(nome), contratos(contratantes(nome))")
    .is("restaurado_em", null);
  if (contratoId) q = q.eq("contrato_id", contratoId);
  const linhas = await primeiraPagina(q.order("excluido_em", { ascending: false }).limit(100));
  return linhas.map((e) => ({
    id: e.id,
    descricao: e.descricao,
    valor: Number(e.valor),
    data: e.data,
    competencia: e.competencia,
    motivo: e.motivo,
    excluido_em: e.excluido_em,
    excluido_por: e.usuarios?.nome ?? "—",
    cliente: e.contratos?.contratantes?.nome ?? "—",
  }));
}

export type LancamentoCompleto = {
  id: string;
  contrato_id: string;
  contrato_numero: string;
  cliente: string;
  tipo: "movimento" | "transferencia";
  sentido: "entrada" | "saida" | null;
  origem: string;
  alimentacao_id: string | null;
  descricao: string;
  valor: number;
  competencia: string;
  data: string | null;
  rubrica_id: string | null;
  rubrica: string | null;
  fornecedor: string | null;
  conta_bancaria_id: string | null;
  conta_destino_id: string | null;
  unidade_id: string | null;
  forma: string | null;
  criado_em: string;
  criado_por: string;
};

export async function lancamentoCompleto(id: string): Promise<LancamentoCompleto | null> {
  const supabase = await criarClienteServidor();
  const { data: l, error } = await supabase
    .from("lancamentos_conecta")
    .select(
      `id, contrato_id, tipo, sentido, origem, alimentacao_id, descricao, valor, competencia, data, rubrica_id, conta_bancaria_id,
       conta_destino_id, unidade_id, forma_pagamento, criado_em, contratos(numero, contratantes(nome)), rubricas(nome, natureza),
       fornecedores(nome), usuarios!lancamentos_conecta_criado_por_fk(nome)`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!l) return null;
  // O pendente importado sem conta (0052) não tem rubrica: o lado vem do `sentido`.
  const natureza = l.rubricas?.natureza;
  return {
    id: l.id,
    contrato_id: l.contrato_id,
    contrato_numero: l.contratos?.numero ?? "—",
    cliente: l.contratos?.contratantes?.nome ?? "—",
    tipo: l.tipo as LancamentoCompleto["tipo"],
    sentido: natureza ? (natureza === "receita" ? "entrada" : "saida") : (l.sentido as LancamentoCompleto["sentido"]),
    origem: l.origem,
    alimentacao_id: l.alimentacao_id,
    descricao: l.descricao,
    valor: Number(l.valor),
    competencia: l.competencia,
    data: l.data,
    rubrica_id: l.rubrica_id,
    rubrica: l.rubricas?.nome ?? null,
    fornecedor: l.fornecedores?.nome ?? null,
    conta_bancaria_id: l.conta_bancaria_id,
    conta_destino_id: l.conta_destino_id,
    unidade_id: l.unidade_id,
    forma: l.forma_pagamento,
    criado_em: l.criado_em,
    criado_por: l.usuarios?.nome ?? "—",
  };
}

// ---- Cadastros do cliente ----

export type ContaDoCliente = { id: string; nome: string; ativo: boolean; saldos: { competencia: string; saldo: number }[] };
export type FornecedorDoCliente = { id: string; nome: string; documento: string | null; ativo: boolean; lancamentos: number };
export type ContaDoPlano = { id: string; nome: string; natureza: string; ativa: boolean; pai_id: string | null };

/** Contas, fornecedores e plano do cliente do contrato, com os desativados. */
export async function cadastrosDoCliente(
  contratoId: string,
): Promise<{ contas: ContaDoCliente[]; fornecedores: FornecedorDoCliente[]; plano: ContaDoPlano[] }> {
  const supabase = await criarClienteServidor();
  const { data: contrato, error } = await supabase.from("contratos").select("contratante_id").eq("id", contratoId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!contrato) return { contas: [], fornecedores: [], plano: [] };
  const cliente = contrato.contratante_id;
  const [contas, fornecedores, plano] = await Promise.all([
    primeiraPagina(
      supabase.from("contas_bancarias").select("id, nome, status, saldos_de_abertura(competencia, saldo)").eq("contratante_id", cliente).order("nome"),
    ),
    lerEmPaginas((de, ate) =>
      supabase
        .from("fornecedores")
        .select("id, nome, documento, status, lancamentos_conecta(count)")
        .eq("contratante_id", cliente)
        .order("nome")
        .order("id")
        .range(de, ate),
    ),
    lerEmPaginas((de, ate) =>
      supabase.from("rubricas").select("id, nome, natureza, status, pai_id").eq("contratante_id", cliente).order("nome").order("id").range(de, ate),
    ),
  ]);
  return {
    contas: contas.map((c) => ({
      id: c.id,
      nome: c.nome,
      ativo: c.status === "ativo",
      saldos: c.saldos_de_abertura
        .map((s) => ({ competencia: s.competencia, saldo: Number(s.saldo) }))
        .sort((a, b) => b.competencia.localeCompare(a.competencia)),
    })),
    fornecedores: fornecedores.map((f) => ({
      id: f.id,
      nome: f.nome,
      documento: f.documento,
      ativo: f.status === "ativo",
      lancamentos: f.lancamentos_conecta[0]?.count ?? 0,
    })),
    plano: plano.map((r) => ({ id: r.id, nome: r.nome, natureza: String(r.natureza), ativa: r.status === "ativo", pai_id: r.pai_id })),
  };
}
