"use server";

import { revalidatePath } from "next/cache";

import { hashDoArquivo } from "@/features/documentos/arquivo";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { registrarAuditoria } from "@/lib/audit";
import { exigirPermissao } from "@/lib/auth/sessao";
import { ErroDeNegocio, mensagemDeErro, type Resultado } from "@/lib/erros";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";

import { extrair, type Extracao } from "./extracao";
import { lerOriginal } from "./leitura";
import { comDocumento } from "./leitura-documento";
import { ErroDeOriginal, validarOriginal } from "./original";
import { rubricasDoContrato, unidadesDoContrato } from "./queries";
import {
  esquemaConferencia,
  esquemaCorrecao,
  esquemaEnvio,
  esquemaFechamento,
  esquemaReabertura,
  esquemaRecusa,
  esquemaTranscricao,
  primeiraMensagem,
} from "./schemas";

/**
 * Mutações do Conecta (0029).
 *
 * Ordem de sempre (CLAUDE.md): Zod → exigirPermissao → operação com o client
 * do usuário (a RLS ainda vale) → registrarAuditoria → revalidatePath.
 * `service_role` só para o arquivo: o bucket `alimentacoes` não tem policy
 * para ninguém (invariante 3).
 */

const BUCKET = "alimentacoes";

async function sugestao(texto: string, contratoId: string): Promise<Extracao> {
  const [rubricas, unidades] = await Promise.all([rubricasDoContrato(contratoId), unidadesDoContrato(contratoId)]);
  return extrair(texto, { rubricas, unidades, hoje: new Date(`${hojeEmBrasilia()}T12:00:00Z`) });
}

function revalidar(id?: string) {
  revalidatePath("/admin/alimentacoes");
  if (id) revalidatePath(`/admin/alimentacoes/${id}`);
}

// ---------------------------------------------------------------------
// Enviar
// ---------------------------------------------------------------------

export type ResultadoEnvio = Resultado<{ id: string; aviso: string | null }>;

/**
 * Recebe o áudio ou a foto, guarda o original, transcreve (se houver chave),
 * sugere os campos e cria a alimentação pendente.
 *
 * Falha da transcrição NÃO impede o envio: o original é o que importa
 * guardar. A alimentação nasce sem texto e a equipe digita na conferência.
 */
export async function enviarAlimentacao(formulario: FormData): Promise<ResultadoEnvio> {
  const validado = esquemaEnvio.safeParse({ contrato_id: formulario.get("contrato_id") });
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };

  const arquivo = formulario.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { ok: false, erro: "Escolha o áudio, a foto ou o PDF que o produtor mandou." };
  }

  let caminho: string | null = null;
  try {
    const usuario = await exigirPermissao("alimentacoes", "criar");
    const conteudo = new Uint8Array(await arquivo.arrayBuffer());
    const original = validarOriginal(conteudo);

    const { texto: transcricao, dados, aviso } = await lerOriginal(conteudo, original, null);
    const regras = transcricao ? await sugestao(transcricao.texto, validado.data.contrato_id) : null;
    const extracao = regras && dados ? comDocumento(regras, dados, original.tipo === "documento") : regras;

    const id = crypto.randomUUID();
    caminho = `${usuario.orgId}/${hojeEmBrasilia().slice(0, 4)}/${id}.${original.extensao}`;
    const { error: erroUpload } = await criarClienteAdmin()
      .storage.from(BUCKET)
      .upload(caminho, conteudo, { contentType: original.mime, upsert: false });
    if (erroUpload) {
      caminho = null;
      console.error("[alimentacoes] upload falhou", erroUpload.message);
      return { ok: false, erro: "Não foi possível guardar o arquivo. Tente de novo em alguns minutos." };
    }

    const supabase = await criarClienteServidor();
    const { error } = await supabase.from("alimentacoes").insert({
      id,
      org_id: usuario.orgId,
      contrato_id: validado.data.contrato_id,
      tipo: original.tipo,
      arquivo_path: caminho,
      arquivo_mime: original.mime,
      arquivo_bytes: conteudo.byteLength,
      arquivo_hash: hashDoArquivo(conteudo),
      enviada_por: usuario.id,
      transcricao: transcricao?.texto ?? null,
      transcricao_origem: transcricao?.origem ?? null,
      extracao,
    });
    if (error) {
      console.error("[alimentacoes] insert falhou", error.code, error.message);
      throw new ErroDeNegocio(
        error.code === "42501"
          ? "Você não pode enviar alimentação neste contrato."
          : "Não foi possível registrar a alimentação. Tente de novo em alguns minutos.",
      );
    }
    caminho = null; // gravou: o arquivo fica

    await registrarAuditoria({
      acao: "criar",
      entidade: "alimentacoes",
      entidadeId: id,
      detalhes: {
        tipo: original.tipo,
        bytes: conteudo.byteLength,
        transcricao: transcricao?.origem ?? null,
        contrato_id: validado.data.contrato_id,
      },
    });
    revalidar();
    return { ok: true, dados: { id, aviso } };
  } catch (erro) {
    if (erro instanceof ErroDeOriginal) return { ok: false, erro: erro.message };
    return { ok: false, erro: mensagemDeErro(erro) };
  } finally {
    // Subiu e não gravou: o arquivo não fica órfão no bucket.
    if (caminho) await criarClienteAdmin().storage.from(BUCKET).remove([caminho]);
  }
}

// ---------------------------------------------------------------------
// Transcrição digitada ou corrigida → nova sugestão
// ---------------------------------------------------------------------

export async function corrigirTranscricao(entrada: unknown): Promise<Resultado> {
  const validado = esquemaTranscricao.safeParse(entrada);
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };

  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();

    const { data: atual, error: erroLeitura } = await supabase
      .from("alimentacoes")
      .select("contrato_id, transcricao, transcricao_origem, extracao")
      .eq("id", validado.data.id)
      .maybeSingle();
    if (erroLeitura) throw new Error(erroLeitura.message);
    if (!atual) return { ok: false, erro: "Alimentação não encontrada." };

    const mudou = atual.transcricao !== validado.data.transcricao;
    const extracao = await sugestao(validado.data.transcricao, atual.contrato_id);
    // Fornecedor e número lidos da foto/PDF continuam valendo; valor e mês
    // passam a vir do texto que a equipe escreveu.
    const documento = (atual.extracao as Extracao | null)?.documento;
    if (documento) extracao.documento = documento;

    const { data, error } = await supabase
      .from("alimentacoes")
      .update({
        transcricao: validado.data.transcricao,
        transcricao_origem: mudou ? "manual" : atual.transcricao_origem,
        extracao,
      })
      .eq("id", validado.data.id)
      .eq("status", "pendente")
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) return { ok: false, erro: "Esta alimentação já foi decidida e não muda mais." };

    await registrarAuditoria({
      acao: "editar",
      entidade: "alimentacoes",
      entidadeId: validado.data.id,
      detalhes: { campo: "transcricao", mudou },
    });
    revalidar(validado.data.id);
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

// ---------------------------------------------------------------------
// Conferir → lançamento
// ---------------------------------------------------------------------

export async function conferirAlimentacao(entrada: unknown): Promise<Resultado<{ lancamentoId: string }>> {
  const validado = esquemaConferencia.safeParse(entrada);
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };
  const v = validado.data;
  const movimento = v.tipo === "movimento";

  try {
    const usuario = await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();

    const fornecedorId = v.fornecedor ? await fornecedorPeloNome(v.id, v.fornecedor, usuario.orgId) : null;

    const { data: lancamentoId, error } = await supabase.rpc("conferir_alimentacao", {
      p_alimentacao: v.id,
      p_rubrica: movimento ? v.rubrica_id : null,
      p_unidade: v.unidade_id,
      p_descricao: v.descricao,
      p_valor: v.valor,
      p_competencia: v.competencia,
      p_custo_de: movimento ? v.custo_de : "propriedade",
      p_responsavel: movimento && v.custo_de === "empresa" ? (v.responsavel ?? undefined) : undefined,
      p_tipo: v.tipo,
      p_fornecedor: fornecedorId ?? undefined,
      p_conta_bancaria: v.conta_bancaria_id ?? undefined,
      p_conta_destino: !movimento ? (v.conta_destino_id ?? undefined) : undefined,
      p_forma_pagamento: v.forma_pagamento ?? undefined,
      p_cheque_numero: v.forma_pagamento === "cheque" ? (v.cheque_numero ?? undefined) : undefined,
    });
    if (error) {
      if (error.code === "P0002") return { ok: false, erro: "Esta alimentação já foi decidida, ou você não pode conferi-la." };
      // As mensagens 22023 são as da própria função (0044): já escritas para quem confere.
      if (error.code === "22023") return { ok: false, erro: error.message };
      if (error.code === "42501") return { ok: false, erro: "Você não tem permissão para conferir alimentações." };
      throw new Error(`${error.code} ${error.message}`);
    }

    await registrarAuditoria({
      acao: "conferir",
      entidade: "alimentacoes",
      entidadeId: v.id,
      detalhes: {
        lancamento_id: lancamentoId,
        tipo: v.tipo,
        rubrica_id: movimento ? v.rubrica_id : null,
        unidade_id: v.unidade_id,
        valor: v.valor,
        competencia: v.competencia,
        custo_de: movimento ? v.custo_de : null,
        responsavel: movimento && v.custo_de === "empresa" ? v.responsavel : null,
        fornecedor_id: fornecedorId,
        conta_bancaria_id: v.conta_bancaria_id,
        conta_destino_id: movimento ? null : v.conta_destino_id,
        forma_pagamento: v.forma_pagamento,
      },
    });
    revalidar(v.id);
    return { ok: true, dados: { lancamentoId: lancamentoId as string } };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

/**
 * O fornecedor digitado na conferência (autocompletar): o do cadastro do
 * cliente com o mesmo nome, sem diferença de caixa, ou um novo (0039).
 * Client do usuário: a RLS decide se ele pode ler e cadastrar.
 */
async function fornecedorPeloNome(alimentacaoId: string, nome: string, orgId: string): Promise<string> {
  const supabase = await criarClienteServidor();
  const { data: alimentacao, error: erroAlimentacao } = await supabase
    .from("alimentacoes")
    .select("contratos(contratante_id)")
    .eq("id", alimentacaoId)
    .maybeSingle();
  if (erroAlimentacao) throw new Error(erroAlimentacao.message);
  const contratanteId = alimentacao?.contratos?.contratante_id;
  if (!contratanteId) throw new ErroDeNegocio("Alimentação não encontrada.");
  return fornecedorDoCliente(contratanteId, nome, orgId, { origem: "conferencia", alimentacao_id: alimentacaoId });
}

/** O fornecedor do cadastro do cliente com este nome (sem diferença de caixa), ou um novo, auditado. */
async function fornecedorDoCliente(
  contratanteId: string,
  nome: string,
  orgId: string,
  origem: Record<string, unknown>,
): Promise<string> {
  const supabase = await criarClienteServidor();
  const { data: existentes, error: erroBusca } = await supabase
    .from("fornecedores")
    .select("id, nome")
    .eq("contratante_id", contratanteId)
    // ilike sem curinga = igual sem diferença de caixa; % e _ do nome escapados.
    .ilike("nome", nome.replace(/[\\%_]/g, (c) => `\\${c}`));
  if (erroBusca) throw new Error(erroBusca.message);
  const existente = existentes?.find((f) => f.nome.trim().toLowerCase() === nome.toLowerCase());
  if (existente) return existente.id;

  const { data: criado, error: erroCriacao } = await supabase
    .from("fornecedores")
    .insert({ org_id: orgId, contratante_id: contratanteId, nome })
    .select("id")
    .single();
  if (erroCriacao) {
    if (erroCriacao.code === "42501") throw new ErroDeNegocio("Você não pode cadastrar fornecedor para este cliente.");
    throw new Error(erroCriacao.message);
  }
  await registrarAuditoria({
    acao: "criar",
    entidade: "fornecedores",
    entidadeId: criado.id,
    detalhes: { contratante_id: contratanteId, ...origem },
  });
  return criado.id;
}

// ---------------------------------------------------------------------
// Corrigir a classificação do lançamento (0049)
// ---------------------------------------------------------------------

/**
 * Rubrica, fornecedor e conta bancária de um lançamento conferido, com o mês
 * aberto. O antes e o depois vão para a auditoria; valor e data não mudam
 * (a função e o trigger do banco recusam).
 */
export async function corrigirLancamento(entrada: unknown): Promise<Resultado> {
  const validado = esquemaCorrecao.safeParse(entrada);
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };
  const v = validado.data;

  try {
    const usuario = await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: antes, error: erroLeitura } = await supabase
      .from("lancamentos_conecta")
      .select("rubrica_id, fornecedor_id, conta_bancaria_id, contrato_id, competencia, contratos(contratante_id)")
      .eq("id", v.id)
      .maybeSingle();
    if (erroLeitura) throw new Error(erroLeitura.message);
    const contratanteId = antes?.contratos?.contratante_id;
    if (!antes || !contratanteId) return { ok: false, erro: "Lançamento não encontrado, ou você não pode corrigi-lo." };

    const fornecedorId = v.fornecedor
      ? await fornecedorDoCliente(contratanteId, v.fornecedor, usuario.orgId, { origem: "correcao", lancamento_id: v.id })
      : null;

    const { error } = await supabase.rpc("corrigir_lancamento", {
      p_lancamento: v.id,
      p_rubrica: v.rubrica_id,
      p_fornecedor: fornecedorId ?? undefined,
      p_conta_bancaria: v.conta_bancaria_id ?? undefined,
    });
    if (error) {
      if (error.code === "P0002" || error.code === "22023") return { ok: false, erro: error.message };
      if (error.code === "42501") return { ok: false, erro: "Você não tem permissão para corrigir lançamentos." };
      throw new Error(`${error.code} ${error.message}`);
    }

    await registrarAuditoria({
      acao: "corrigir",
      entidade: "lancamentos_conecta",
      entidadeId: v.id,
      detalhes: {
        contrato_id: antes.contrato_id,
        competencia: antes.competencia,
        antes: { rubrica_id: antes.rubrica_id, fornecedor_id: antes.fornecedor_id, conta_bancaria_id: antes.conta_bancaria_id },
        depois: { rubrica_id: v.rubrica_id, fornecedor_id: fornecedorId, conta_bancaria_id: v.conta_bancaria_id },
      },
    });
    revalidatePath("/admin/alimentacoes/fechamento");
    revalidatePath(`/admin/alimentacoes/lancamentos/${v.id}`);
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

// ---------------------------------------------------------------------
// Recusar
// ---------------------------------------------------------------------

export async function recusarAlimentacao(entrada: unknown): Promise<Resultado> {
  const validado = esquemaRecusa.safeParse(entrada);
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };

  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    // decidida_por e decidida_em: quem grava é o trigger, com o usuário logado.
    const { data, error } = await supabase
      .from("alimentacoes")
      .update({ status: "recusada", motivo_recusa: validado.data.motivo })
      .eq("id", validado.data.id)
      .eq("status", "pendente")
      .select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) return { ok: false, erro: "Esta alimentação já foi decidida, ou você não pode recusá-la." };

    await registrarAuditoria({
      acao: "recusar",
      entidade: "alimentacoes",
      entidadeId: validado.data.id,
      detalhes: { motivo: validado.data.motivo },
    });
    revalidar(validado.data.id);
    return { ok: true };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}

/**
 * Fecha o mês do contrato (0050): o banco confere pendências e extrato de
 * novo — a tela só adianta o aviso. Auditoria com o que foi conferido.
 */
export async function fecharMes(entrada: unknown): Promise<Resultado> {
  const validado = esquemaFechamento.safeParse(entrada);
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };
  const v = validado.data;

  try {
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: id, error } = await supabase.rpc("fechar_mes", {
      p_contrato: v.contrato_id,
      p_competencia: v.competencia,
      p_extratos: v.extratos,
    });
    if (error) {
      if (error.code === "22023") return { ok: false, erro: error.message };
      if (error.code === "42501") return { ok: false, erro: "Você não pode fechar o mês deste contrato." };
      throw new Error(`${error.code} ${error.message}`);
    }

    await registrarAuditoria({
      acao: "fechar_mes",
      entidade: "fechamentos_de_mes",
      entidadeId: id,
      detalhes: { contrato_id: v.contrato_id, competencia: v.competencia, extratos: v.extratos },
    });
    revalidatePath("/admin/alimentacoes/fechamento");
    revalidatePath(`/empresa/contratos/${v.contrato_id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: mensagemDeErro(e) };
  }
}

/** Reabre o mês fechado — só o Admin geral, com motivo, que vai à auditoria. */
export async function reabrirMes(entrada: unknown): Promise<Resultado> {
  const validado = esquemaReabertura.safeParse(entrada);
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };
  const v = validado.data;

  try {
    await exigirPermissao("administracao", "editar");
    await exigirPermissao("alimentacoes", "editar");
    const supabase = await criarClienteServidor();
    const { data: id, error } = await supabase.rpc("reabrir_mes", {
      p_contrato: v.contrato_id,
      p_competencia: v.competencia,
      p_motivo: v.motivo,
    });
    if (error) {
      if (error.code === "22023" || error.code === "P0002") return { ok: false, erro: error.message };
      if (error.code === "42501") return { ok: false, erro: "Só o Admin geral reabre um mês fechado." };
      throw new Error(`${error.code} ${error.message}`);
    }

    await registrarAuditoria({
      acao: "reabrir_mes",
      entidade: "fechamentos_de_mes",
      entidadeId: id,
      detalhes: { contrato_id: v.contrato_id, competencia: v.competencia, motivo: v.motivo },
    });
    revalidatePath("/admin/alimentacoes/fechamento");
    revalidatePath(`/empresa/contratos/${v.contrato_id}`);
    return { ok: true };
  } catch (e) {
    return { ok: false, erro: mensagemDeErro(e) };
  }
}
