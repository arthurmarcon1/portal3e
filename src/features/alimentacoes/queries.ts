import "server-only";

import { criarClienteServidor } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";

import type { Extracao } from "./extracao";
import { planoDoCliente, type OpcaoDeRubrica } from "./plano";
import type { HistoricoDoFornecedor } from "./sugestao";

/**
 * Leituras do Conecta. Client do usuário, sempre: quem decide o que aparece
 * é a RLS de `alimentacoes`, `lancamentos` e `rubricas` (0030).
 */

type StatusAlimentacao = Database["public"]["Enums"]["status_alimentacao"];
export type TipoAlimentacao = Database["public"]["Enums"]["tipo_alimentacao"];

export type AlimentacaoLinha = {
  id: string;
  tipo: TipoAlimentacao;
  status: StatusAlimentacao;
  criado_em: string;
  contrato_numero: string;
  transcricao: string | null;
  extracao: Extracao | null;
  /** Por onde chegou (0036): portal, whatsapp ou simulador. */
  canal: string;
};

export const ALIMENTACOES_POR_PAGINA = 30;

/** A fila, filtrada e paginada, mais a contagem de pendentes para a aba. Da mais recente à mais antiga. */
export async function listarAlimentacoes(filtro: {
  status?: StatusAlimentacao;
  contrato?: string;
  busca?: string;
  pagina: number;
}): Promise<{ linhas: AlimentacaoLinha[]; total: number; pendentes: number }> {
  const supabase = await criarClienteServidor();
  const de = (filtro.pagina - 1) * ALIMENTACOES_POR_PAGINA;
  let q = supabase
    .from("alimentacoes")
    .select("id, tipo, status, criado_em, transcricao, extracao, canal, contratos(numero, contratantes(nome))", { count: "exact" });
  if (filtro.status) q = q.eq("status", filtro.status);
  if (filtro.contrato) q = q.eq("contrato_id", filtro.contrato);
  // "%", "_" e "\\" digitados são texto, não curinga.
  if (filtro.busca) q = q.ilike("transcricao", `%${filtro.busca.replace(/[\\%_]/g, "\\$&")}%`);
  let p = supabase.from("alimentacoes").select("id", { count: "exact", head: true }).eq("status", "pendente");
  if (filtro.contrato) p = p.eq("contrato_id", filtro.contrato);
  const [{ data, error, count }, pendentes] = await Promise.all([
    q.order("criado_em", { ascending: false }).order("id").range(de, de + ALIMENTACOES_POR_PAGINA - 1),
    p,
  ]);
  // Página além do fim (link antigo): lista vazia, não erro.
  if (error && error.code !== "PGRST103") throw new Error(error.message);
  if (pendentes.error) throw new Error(pendentes.error.message);
  return {
    total: count ?? 0,
    pendentes: pendentes.count ?? 0,
    linhas: (data ?? []).map((a) => ({
      id: a.id,
      tipo: a.tipo,
      status: a.status,
      criado_em: a.criado_em,
      contrato_numero: a.contratos?.contratantes?.nome ?? a.contratos?.numero ?? "—",
      transcricao: a.transcricao,
      extracao: a.extracao as Extracao | null,
      canal: a.canal,
    })),
  };
}

export type Lancamento = {
  id: string;
  /** 0043: movimento ou transferência. */
  tipo: string;
  fornecedor_nome: string | null;
  forma_pagamento: string | null;
  cheque_numero: string | null;
  conta_nome: string | null;
  conta_destino_nome: string | null;
  descricao: string;
  valor: number;
  competencia: string;
  rubrica_nome: string;
  unidade_nome: string | null;
  criado_em: string;
};

export type Alimentacao = AlimentacaoLinha & {
  contrato_id: string;
  arquivo_mime: string;
  transcricao_origem: string | null;
  motivo_recusa: string | null;
  decidida_em: string | null;
  decidida_por_nome: string | null;
  enviada_por_nome: string | null;
  lancamento: Lancamento | null;
};

export async function buscarAlimentacao(id: string): Promise<Alimentacao | null> {
  const supabase = await criarClienteServidor();
  const { data: a, error } = await supabase
    .from("alimentacoes")
    .select(
      `id, tipo, status, criado_em, transcricao, transcricao_origem, extracao, canal, contrato_id, arquivo_mime,
       motivo_recusa, decidida_em, contratos(numero),
       enviada:usuarios!alimentacoes_enviada_por_fk(nome),
       decidida:usuarios!alimentacoes_decidida_por_fk(nome)`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!a) return null;

  const { data: l, error: erroLancamento } = await supabase
    .from("lancamentos_conecta")
    .select(
      `id, descricao, valor, competencia, criado_em, tipo, forma_pagamento, cheque_numero,
       rubricas(nome), unidades(nome), fornecedores(nome),
       conta:contas_bancarias!lancamentos_conecta_conta_bancaria_fk(nome),
       destino:contas_bancarias!lancamentos_conecta_conta_destino_fk(nome)`,
    )
    .eq("alimentacao_id", id)
    .maybeSingle();
  if (erroLancamento) throw new Error(erroLancamento.message);

  return {
    id: a.id,
    tipo: a.tipo,
    status: a.status,
    criado_em: a.criado_em,
    contrato_id: a.contrato_id,
    contrato_numero: a.contratos?.numero ?? "—",
    arquivo_mime: a.arquivo_mime,
    transcricao: a.transcricao,
    transcricao_origem: a.transcricao_origem,
    extracao: a.extracao as Extracao | null,
    canal: a.canal,
    motivo_recusa: a.motivo_recusa,
    decidida_em: a.decidida_em,
    enviada_por_nome: a.enviada?.nome ?? null,
    decidida_por_nome: a.decidida?.nome ?? null,
    lancamento: l
      ? {
          id: l.id,
          tipo: l.tipo,
          fornecedor_nome: l.fornecedores?.nome ?? null,
          forma_pagamento: l.forma_pagamento,
          cheque_numero: l.cheque_numero,
          conta_nome: l.conta?.nome ?? null,
          conta_destino_nome: l.destino?.nome ?? null,
          descricao: l.descricao,
          valor: Number(l.valor),
          competencia: l.competencia,
          criado_em: l.criado_em,
          rubrica_nome: l.rubricas?.nome ?? "—",
          unidade_nome: l.unidades?.nome ?? null,
        }
      : null,
  };
}

export type Opcao = { id: string; nome: string };

export type OpcoesDeConferencia = {
  rubricas: OpcaoDeRubrica[];
  unidades: Opcao[];
  /** Cadastros do cliente do contrato (0039, 0040). */
  fornecedores: string[];
  contas: Opcao[];
  /** Para onde cada fornecedor costuma ir (0048). */
  historico: HistoricoDoFornecedor[];
};

/** O plano de contas do cliente do contrato, as unidades e os cadastros — os campos da conferência. */
export async function opcoesDeConferencia(contratoId: string): Promise<OpcoesDeConferencia> {
  const [rubricas, unidades, cadastros, historico] = await Promise.all([
    rubricasDoContrato(contratoId),
    unidadesDoContrato(contratoId),
    cadastrosDoContrato(contratoId),
    historicoDosFornecedores(contratoId),
  ]);
  return { rubricas, unidades, ...cadastros, historico };
}

/**
 * A rubrica mais usada por cada fornecedor do cliente, nos últimos 20
 * lançamentos dele — contagem do banco, sem IA (0048).
 */
export async function historicoDosFornecedores(contratoId: string): Promise<HistoricoDoFornecedor[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("sugestoes_por_fornecedor", { p_contrato: contratoId });
  if (error) throw new Error(error.message);
  return (data ?? []).map((h) => ({ fornecedor: h.fornecedor, rubrica_id: h.rubrica_id, vezes: h.vezes, de: h.de }));
}

/** Fornecedores e contas ativos do cliente do contrato. A RLS recorta pelo escopo. */
export async function cadastrosDoContrato(contratoId: string): Promise<{ fornecedores: string[]; contas: Opcao[] }> {
  const supabase = await criarClienteServidor();
  const { data: contrato, error } = await supabase.from("contratos").select("contratante_id").eq("id", contratoId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!contrato) return { fornecedores: [], contas: [] };
  const [fornecedores, contas] = await Promise.all([
    supabase.from("fornecedores").select("nome").eq("contratante_id", contrato.contratante_id).eq("status", "ativo").order("nome"),
    supabase.from("contas_bancarias").select("id, nome").eq("contratante_id", contrato.contratante_id).eq("status", "ativo").order("nome"),
  ]);
  if (fornecedores.error) throw new Error(fornecedores.error.message);
  if (contas.error) throw new Error(contas.error.message);
  return { fornecedores: (fornecedores.data ?? []).map((f) => f.nome), contas: contas.data ?? [] };
}

/**
 * Rubricas em que se lança neste contrato (0042): o plano próprio do cliente
 * do contrato, se houver, senão as da organização. A RLS já recorta o que a
 * pessoa enxerga; `planoDoCliente()` escolhe o plano.
 */
export async function rubricasDoContrato(contratoId: string): Promise<OpcaoDeRubrica[]> {
  const supabase = await criarClienteServidor();
  const [rubricas, contrato] = await Promise.all([
    supabase.from("rubricas").select("id, nome, palavras_chave, pai_id, contratante_id, natureza").eq("status", "ativo"),
    supabase.from("contratos").select("contratante_id").eq("id", contratoId).maybeSingle(),
  ]);
  if (rubricas.error) throw new Error(rubricas.error.message);
  if (contrato.error) throw new Error(contrato.error.message);
  return planoDoCliente(rubricas.data ?? [], contrato.data?.contratante_id ?? null);
}

export async function unidadesDoContrato(contratoId: string): Promise<Opcao[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("contrato_unidades")
    .select("unidades(id, nome)")
    .eq("contrato_id", contratoId);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .flatMap((c) => (c.unidades ? [{ id: c.unidades.id, nome: c.unidades.nome }] : []))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Contratos ativos em que esta pessoa pode enviar alimentação (escopo pela RLS). */
export async function contratosParaEnvio(): Promise<Opcao[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("contratos")
    .select("id, numero, contratantes(nome)")
    .eq("status", "ativo")
    .order("numero");
  if (error) throw new Error(error.message);
  return (data ?? []).map((c) => ({ id: c.id, nome: `${c.numero} · ${c.contratantes?.nome ?? ""}` }));
}
