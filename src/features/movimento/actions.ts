"use server";

import { revalidatePath } from "next/cache";

import { registrarAuditoria } from "@/lib/audit";
import { exigirPermissao } from "@/lib/auth/sessao";
import { mensagemDeErro, type Resultado } from "@/lib/erros";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { FormaDePagamento } from "@/features/alimentacoes/forma-de-pagamento";

import { carregarOpcoesDoContrato, type OpcoesDoContrato } from "./queries";
import {
  esquemaCancelamento,
  esquemaContaBancaria,
  esquemaEdicaoDeLancamento,
  esquemaEdicaoDePrevisto,
  esquemaEdicaoDeRubrica,
  esquemaExclusao,
  esquemaFornecedor,
  esquemaMovimento,
  esquemaNovaConta,
  esquemaPagamento,
  esquemaRestauracao,
  esquemaSaldo,
  esquemaSoContrato,
  esquemaSoPrevisto,
  esquemaTransferencia,
} from "./schemas";

/**
 * Trabalho no contrato pela tela (0053, 0054): lançar, prever, pagar, editar,
 * excluir, desfazer, transferir e cuidar dos cadastros do cliente. A checagem de escopo e as regras do plano moram nas
 * funções do banco; aqui é Zod, permissão, RPC, auditoria e revalidação.
 */

function primeira(erro: { issues: { message: string }[] }): string {
  return erro.issues[0]?.message ?? "Confira os campos e tente de novo.";
}

type ErroRpc = { code?: string; message: string } | null;

function traduzir(error: ErroRpc, semPermissao: string): { ok: false; erro: string } | null {
  if (!error) return null;
  if (error.code === "42501") return { ok: false, erro: semPermissao };
  // Mês fechado já vem do banco com o mês e a quem pedir.
  if (error.code === "22023" || error.code === "P0002" || error.code === "23505") return { ok: false, erro: error.message };
  throw new Error(`${error.code} ${error.message}`);
}

function revalidar() {
  revalidatePath("/admin", "layout");
  revalidatePath("/empresa", "layout");
  revalidatePath("/cliente", "layout");
}

export async function registrarMovimento(entrada: unknown): Promise<Resultado<{ quantos: number }>> {
  const v = esquemaMovimento.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  const m = v.data;
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const comum = {
      p_contrato: m.contrato,
      p_sentido: m.sentido,
      p_valor: m.valor,
      p_descricao: m.descricao,
      p_fornecedor: m.fornecedor,
      p_conta_bancaria: m.conta_bancaria,
      p_unidade: m.unidade,
      p_forma: m.forma as FormaDePagamento | undefined,
    };
    if (m.tipo === "realizado") {
      const { data: id, error } = await supabase.rpc("lancar_manual", { ...comum, p_data: m.data, p_rubrica: m.rubrica! });
      const falha = traduzir(error, "Você não pode lançar neste contrato.");
      if (falha) return falha;
      await registrarAuditoria({
        acao: "criar",
        entidade: "lancamentos_conecta",
        entidadeId: id ?? undefined,
        detalhes: { origem: "manual", contrato_id: m.contrato, sentido: m.sentido, valor: m.valor, data: m.data },
      });
      revalidar();
      return { ok: true, dados: { quantos: 1 } };
    }
    const { data: quantos, error } = await supabase.rpc("prever", {
      ...comum,
      p_vencimento: m.data,
      p_rubrica: m.rubrica,
      p_vezes: m.vezes,
    });
    const falha = traduzir(error, "Você não pode lançar neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "criar",
      entidade: "previstos_conecta",
      detalhes: { contrato_id: m.contrato, sentido: m.sentido, valor: m.valor, vencimento: m.data, vezes: m.vezes },
    });
    revalidar();
    return { ok: true, dados: { quantos: quantos ?? m.vezes } };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function pagarPrevisto(entrada: unknown): Promise<Resultado> {
  const v = esquemaPagamento.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  const p = v.data;
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: lancamento, error } = await supabase.rpc("pagar_previsto", {
      p_previsto: p.previsto,
      p_data: p.data,
      p_valor: p.valor,
      p_rubrica: p.rubrica,
      p_conta_bancaria: p.conta_bancaria,
    });
    const falha = traduzir(error, "Você não pode registrar pagamentos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "editar",
      entidade: "previstos_conecta",
      entidadeId: p.previsto,
      detalhes: { status: "pago", lancamento_id: lancamento, data: p.data, valor: p.valor ?? null },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function cancelarPrevisto(entrada: unknown): Promise<Resultado> {
  const v = esquemaCancelamento.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: quantos, error } = await supabase.rpc("cancelar_previsto", {
      p_previsto: v.data.previsto,
      p_motivo: v.data.motivo,
      p_seguintes: v.data.seguintes,
    });
    const falha = traduzir(error, "Você não pode cancelar previstos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "editar",
      entidade: "previstos_conecta",
      entidadeId: v.data.previsto,
      detalhes: { status: "cancelado", motivo: v.data.motivo, quantos },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function criarContaDoPlano(entrada: unknown): Promise<Resultado> {
  const v = esquemaNovaConta.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: contrato } = await supabase.from("contratos").select("contratante_id").eq("id", v.data.contrato).maybeSingle();
    if (!contrato) return { ok: false, erro: "Contrato não encontrado, ou fora do seu escopo." };
    const { data: id, error } = await supabase.rpc("criar_rubrica", {
      p_contratante: contrato.contratante_id,
      p_nome: v.data.nome,
      p_natureza: v.data.natureza,
      p_pai: v.data.pai,
    });
    const falha = traduzir(error, "Você não pode mudar o plano de contas deste cliente.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "criar",
      entidade: "rubricas",
      entidadeId: id ?? undefined,
      detalhes: { contratante_id: contrato.contratante_id, nome: v.data.nome, pai_id: v.data.pai ?? null },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

// ---------------------------------------------------------------------
// Edição (0054)
// ---------------------------------------------------------------------

/** O que os formulários do contrato oferecem para escolher. Carrega quando o diálogo abre. */
export async function opcoesDoContrato(contrato: string): Promise<Resultado<OpcoesDoContrato>> {
  const v = esquemaSoContrato.safeParse(contrato);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    await exigirPermissao("alimentacoes", "ver");
    return { ok: true, dados: await carregarOpcoesDoContrato(v.data) };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function editarPrevisto(entrada: unknown): Promise<Resultado<{ quantos: number }>> {
  const v = esquemaEdicaoDePrevisto.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  const p = v.data;
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: antes } = await supabase
      .from("previstos_conecta")
      .select("vencimento, valor, descricao, rubrica_id, fornecedor_id, conta_bancaria_id, unidade_id, forma_pagamento")
      .eq("id", p.previsto)
      .maybeSingle();
    const { data: quantos, error } = await supabase.rpc("editar_previsto", {
      p_previsto: p.previsto,
      p_vencimento: p.data,
      p_valor: p.valor,
      p_descricao: p.descricao,
      p_rubrica: p.rubrica,
      p_fornecedor: p.fornecedor,
      p_conta_bancaria: p.conta_bancaria,
      p_unidade: p.unidade,
      p_forma: p.forma as FormaDePagamento | undefined,
      p_seguintes: p.seguintes,
    });
    const falha = traduzir(error, "Você não pode editar previstos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "editar",
      entidade: "previstos_conecta",
      entidadeId: p.previsto,
      detalhes: { antes, depois: { ...p, previsto: undefined }, quantos },
    });
    revalidar();
    return { ok: true, dados: { quantos: quantos ?? 1 } };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function desfazerPagamento(entrada: unknown): Promise<Resultado> {
  const v = esquemaSoPrevisto.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: lancamento, error } = await supabase.rpc("desfazer_pagamento", { p_previsto: v.data.previsto });
    const falha = traduzir(error, "Você não pode desfazer pagamentos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "editar",
      entidade: "previstos_conecta",
      entidadeId: v.data.previsto,
      detalhes: { status: "previsto", pagamento_desfeito: true, lancamento_excluido: lancamento },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function reabrirPrevisto(entrada: unknown): Promise<Resultado> {
  const v = esquemaSoPrevisto.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { error } = await supabase.rpc("reabrir_previsto", { p_previsto: v.data.previsto });
    const falha = traduzir(error, "Você não pode reabrir previstos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "editar",
      entidade: "previstos_conecta",
      entidadeId: v.data.previsto,
      detalhes: { status: "previsto", reaberto: true },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function editarLancamento(entrada: unknown): Promise<Resultado> {
  const v = esquemaEdicaoDeLancamento.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  const l = v.data;
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: antes } = await supabase
      .from("lancamentos_conecta")
      .select(
        "valor, data, competencia, descricao, rubrica_id, fornecedor_id, conta_bancaria_id, conta_destino_id, unidade_id, forma_pagamento, contrato_id",
      )
      .eq("id", l.lancamento)
      .maybeSingle();
    if (!antes) return { ok: false, erro: "Lançamento não encontrado, ou fora do seu escopo." };
    const { error } = await supabase.rpc("editar_lancamento", {
      p_lancamento: l.lancamento,
      p_valor: l.valor,
      p_descricao: l.descricao,
      p_data: l.data,
      p_rubrica: l.rubrica,
      p_fornecedor: l.fornecedor,
      p_conta_bancaria: l.conta_bancaria,
      p_conta_destino: l.conta_destino,
      p_unidade: l.unidade,
      p_forma: l.forma as FormaDePagamento | undefined,
      p_motivo: l.motivo,
    });
    const falha = traduzir(error, "Você não pode editar lançamentos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "corrigir",
      entidade: "lancamentos_conecta",
      entidadeId: l.lancamento,
      detalhes: { antes, depois: { ...l, lancamento: undefined, motivo: undefined }, motivo: l.motivo ?? null },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function excluirLancamento(entrada: unknown): Promise<Resultado<{ excluido: string }>> {
  const v = esquemaExclusao.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: excluido, error } = await supabase.rpc("excluir_lancamento", { p_lancamento: v.data.lancamento, p_motivo: v.data.motivo });
    const falha = traduzir(error, "Você não pode excluir lançamentos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "excluir",
      entidade: "lancamentos_conecta",
      entidadeId: v.data.lancamento,
      detalhes: { motivo: v.data.motivo, excluido_id: excluido },
    });
    revalidar();
    return { ok: true, dados: { excluido: excluido! } };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function restaurarLancamento(entrada: unknown): Promise<Resultado> {
  const v = esquemaRestauracao.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: lancamento, error } = await supabase.rpc("restaurar_lancamento", { p_excluido: v.data.excluido });
    const falha = traduzir(error, "Você não pode restaurar lançamentos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "restaurar",
      entidade: "lancamentos_conecta",
      entidadeId: lancamento ?? undefined,
      detalhes: { excluido_id: v.data.excluido },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function transferirEntreContas(entrada: unknown): Promise<Resultado> {
  const v = esquemaTransferencia.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  const t = v.data;
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: id, error } = await supabase.rpc("transferir_entre_contas", {
      p_contrato: t.contrato,
      p_data: t.data,
      p_valor: t.valor,
      p_origem: t.origem,
      p_destino: t.destino,
      p_descricao: t.descricao,
    });
    const falha = traduzir(error, "Você não pode lançar neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "criar",
      entidade: "lancamentos_conecta",
      entidadeId: id ?? undefined,
      detalhes: { origem: "manual", tipo: "transferencia", contrato_id: t.contrato, valor: t.valor, data: t.data, de: t.origem, para: t.destino },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

// ---------------------------------------------------------------------
// Cadastros do cliente (0039, 0040, 0054)
// ---------------------------------------------------------------------

const SEM_CADASTRO = "Você não pode mudar os cadastros deste cliente.";

/** O cliente do contrato, se estiver no escopo de quem chama. */
async function clienteDoContrato(contrato: string): Promise<{ contratante_id: string; org_id: string } | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from("contratos").select("contratante_id, org_id").eq("id", contrato).maybeSingle();
  return data;
}

async function salvarCadastro(
  tabela: "contas_bancarias" | "fornecedores",
  contrato: string,
  id: string | undefined,
  campos: { nome: string; status: "ativo" | "inativo" },
  repetido: string,
  documento?: string | null,
): Promise<Resultado> {
  await exigirPermissao("alimentacoes", "editar");
  const cliente = await clienteDoContrato(contrato);
  if (!cliente) return { ok: false, erro: "Contrato não encontrado, ou fora do seu escopo." };
  const supabase = await criarClienteServidor();
  const antes = id
    ? (await supabase.from(tabela).select("*").eq("id", id).eq("contratante_id", cliente.contratante_id).maybeSingle()).data
    : null;
  const gravar = () => {
    if (tabela === "fornecedores") {
      const t = supabase.from("fornecedores");
      const linha = { ...campos, documento };
      return id
        ? t.update(linha).eq("id", id).eq("contratante_id", cliente.contratante_id).select("id")
        : t.insert({ ...linha, ...cliente }).select("id");
    }
    const t = supabase.from("contas_bancarias");
    return id
      ? t.update(campos).eq("id", id).eq("contratante_id", cliente.contratante_id).select("id")
      : t.insert({ ...campos, ...cliente }).select("id");
  };
  const { data, error } = await gravar();
  if (error?.code === "23505") return { ok: false, erro: repetido };
  const falha = traduzir(error, SEM_CADASTRO);
  if (falha) return falha;
  if (!data?.length) return { ok: false, erro: SEM_CADASTRO };
  await registrarAuditoria({
    acao: id ? "editar" : "criar",
    entidade: tabela,
    entidadeId: data[0].id,
    detalhes: { contratante_id: cliente.contratante_id, antes: antes ? { nome: antes.nome, status: antes.status } : null, depois: campos },
  });
  revalidar();
  return { ok: true };
}

export async function salvarContaBancaria(entrada: unknown): Promise<Resultado> {
  const v = esquemaContaBancaria.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    const { contrato, id, nome, ativo } = v.data;
    return await salvarCadastro(
      "contas_bancarias",
      contrato,
      id,
      { nome, status: ativo ? "ativo" : "inativo" },
      "Este cliente já tem uma conta com esse nome.",
    );
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function salvarFornecedor(entrada: unknown): Promise<Resultado> {
  const v = esquemaFornecedor.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    const { contrato, id, nome, documento, ativo } = v.data;
    return await salvarCadastro(
      "fornecedores",
      contrato,
      id,
      { nome, status: ativo ? "ativo" : "inativo" },
      "Este cliente já tem um fornecedor com esse nome.",
      documento,
    );
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

/** Saldo da conta no dia 1 do mês. Um por conta e mês: informar de novo corrige. */
export async function salvarSaldoDeAbertura(entrada: unknown): Promise<Resultado> {
  const v = esquemaSaldo.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  const s = v.data;
  try {
    await exigirPermissao("alimentacoes", "editar");
    const cliente = await clienteDoContrato(s.contrato);
    if (!cliente) return { ok: false, erro: "Contrato não encontrado, ou fora do seu escopo." };
    const supabase = await criarClienteServidor();
    const { data: conta } = await supabase
      .from("contas_bancarias")
      .select("id")
      .eq("id", s.conta)
      .eq("contratante_id", cliente.contratante_id)
      .maybeSingle();
    if (!conta) return { ok: false, erro: "Esta conta não é deste cliente." };
    const competencia = `${s.mes}-01`;
    const { data: antes } = await supabase
      .from("saldos_de_abertura")
      .select("id, saldo")
      .eq("conta_bancaria_id", s.conta)
      .eq("competencia", competencia)
      .maybeSingle();
    const { error } = antes
      ? await supabase.from("saldos_de_abertura").update({ saldo: s.saldo }).eq("id", antes.id)
      : await supabase.from("saldos_de_abertura").insert({ org_id: cliente.org_id, conta_bancaria_id: s.conta, competencia, saldo: s.saldo });
    const falha = traduzir(error, SEM_CADASTRO);
    if (falha) return falha;
    await registrarAuditoria({
      acao: antes ? "editar" : "criar",
      entidade: "saldos_de_abertura",
      entidadeId: antes?.id,
      detalhes: { conta_bancaria_id: s.conta, competencia, antes: antes ? Number(antes.saldo) : null, depois: s.saldo },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

export async function editarContaDoPlano(entrada: unknown): Promise<Resultado> {
  const v = esquemaEdicaoDeRubrica.safeParse(entrada);
  if (!v.success) return { ok: false, erro: primeira(v.error) };
  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: antes } = await supabase.from("rubricas").select("nome, status").eq("id", v.data.rubrica).maybeSingle();
    const { error } = await supabase.rpc("editar_rubrica", { p_rubrica: v.data.rubrica, p_nome: v.data.nome, p_ativa: v.data.ativa });
    const falha = traduzir(error, "Você não pode mudar o plano de contas deste cliente.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "editar",
      entidade: "rubricas",
      entidadeId: v.data.rubrica,
      detalhes: { antes, depois: { nome: v.data.nome, ativa: v.data.ativa } },
    });
    revalidar();
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}
