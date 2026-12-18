"use server";

import { revalidatePath } from "next/cache";

import { registrarAuditoria } from "@/lib/audit";
import { exigirPermissao } from "@/lib/auth/sessao";
import { mensagemDeErro, type Resultado } from "@/lib/erros";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { FormaDePagamento } from "@/features/alimentacoes/forma-de-pagamento";

import { esquemaCancelamento, esquemaMovimento, esquemaNovaConta, esquemaPagamento } from "./schemas";

/**
 * Trabalho no contrato pela tela (0053): lançar, prever, pagar, cancelar e
 * criar conta no plano. A checagem de escopo e as regras do plano moram nas
 * funções do banco; aqui é Zod, permissão, RPC, auditoria e revalidação.
 */

function primeira(erro: { issues: { message: string }[] }): string {
  return erro.issues[0]?.message ?? "Confira os campos e tente de novo.";
}

type ErroRpc = { code?: string; message: string } | null;

function traduzir(error: ErroRpc, semPermissao: string): Resultado | null {
  if (!error) return null;
  if (error.code === "42501") return { ok: false, erro: semPermissao };
  if (error.code === "22023" || error.code === "P0002" || error.code === "23505") return { ok: false, erro: error.message };
  if (error.code === "55000" || /fechado/i.test(error.message)) {
    return { ok: false, erro: "O mês desta data está fechado. Reabra o mês no fechamento, ou use outra data." };
  }
  throw new Error(`${error.code} ${error.message}`);
}

function revalidar() {
  revalidatePath("/admin/alimentacoes/movimento");
  revalidatePath("/admin/alimentacoes/fechamento");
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
      if (falha) return falha as Resultado<{ quantos: number }>;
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
    if (falha) return falha as Resultado<{ quantos: number }>;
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
    const { error } = await supabase.rpc("cancelar_previsto", { p_previsto: v.data.previsto, p_motivo: v.data.motivo });
    const falha = traduzir(error, "Você não pode cancelar previstos neste contrato.");
    if (falha) return falha;
    await registrarAuditoria({
      acao: "editar",
      entidade: "previstos_conecta",
      entidadeId: v.data.previsto,
      detalhes: { status: "cancelado", motivo: v.data.motivo },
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
