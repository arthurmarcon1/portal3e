"use server";

import { revalidatePath } from "next/cache";

import { registrarAuditoria } from "@/lib/audit";
import { exigirPermissao } from "@/lib/auth/sessao";
import { ErroDeNegocio, mensagemDeErro, type Resultado } from "@/lib/erros";
import { ErroDePlanilha, lerAbasTipadas } from "@/lib/planilha";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";

import {
  abaIgnoradaPorPadrao,
  acharCabecalho,
  colunasDasAbas,
  ehAbaDoPlano,
  ErroDeMapeamento,
  prepararImportacao,
  sugerirMapeamento,
  type AbaBruta,
  type Cabecalho,
  type CelulaBruta,
  type ColunaDoCabecalho,
  type LinhaDoRelatorio,
  type Mapeamento,
  type Preparacao,
} from "./mapeamento";
import { contratoParaImportar, ErroSemAcesso, estadoParaImportacao, mapeamentosSalvos } from "./queries";
import { esquemaArquivo, esquemaImportacao, esquemaSalvarMapeamento, primeiraMensagem, TAMANHO_MAXIMO } from "./schemas";

/**
 * Importação de lançamentos pela tela (0052). Toda ação: Zod → permissão
 * (`importacao:criar`, de novo no banco) → operação com o client do usuário
 * → auditoria → revalidatePath. A planilha vem a cada passo e é relida no
 * servidor: o que se grava é o que o servidor leu, nunca o que o navegador
 * diz que leu.
 */

const LINHAS_DA_AMOSTRA = 6;

export type AbaDoArquivo = {
  nome: string;
  cabecalho: Cabecalho | null;
  /** O cabeçalho e as primeiras linhas com dado depois dele (ou o começo da aba, sem cabeçalho). */
  amostra: { linha: number; celulas: CelulaBruta[] }[];
  linhasComDado: number;
  ehPlano: boolean;
  ignoradaPorPadrao: boolean;
};

export type LeituraDoArquivo = {
  arquivo: string;
  abas: AbaDoArquivo[];
  colunas: ColunaDoCabecalho[];
  sugestao: Mapeamento;
  /** Colunas do mapeamento salvo que não existem nesta planilha. */
  colunasPerdidas: string[];
  mapeamentoUsado: { id: string; nome: string } | null;
};

export type PreVisualizacao = Omit<Preparacao, "dados"> & {
  contrato: { numero: string; cliente: string };
  aGravar: { lancamentos: number; saldos: number; contasDoPlano: number };
};

export type RelatorioFinal = {
  contrato: { numero: string; cliente: string };
  arquivo: string;
  linhas: LinhaDoRelatorio[];
  gravado: {
    lancamentosNovos: number;
    pendentesNovos: number;
    transferenciasNovas: number;
    rubricasNovas: number;
    fornecedoresNovos: number;
    contasNovas: number;
    saldosGravados: number;
    saldosForaPorMesFechado: number;
  };
};

async function arquivoDo(formData: FormData): Promise<File> {
  const arquivo = formData.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) throw new ErroDeNegocio("Escolha a planilha.");
  if (arquivo.size > TAMANHO_MAXIMO) throw new ErroDeNegocio("A planilha passa de 8 MB. Tire as abas que não são do livro caixa e tente de novo.");
  return arquivo;
}

async function lerAbas(arquivo: File): Promise<AbaBruta[]> {
  try {
    return await lerAbasTipadas(arquivo);
  } catch (erro) {
    if (erro instanceof ErroDePlanilha) throw new ErroDeNegocio(erro.message);
    throw erro;
  }
}

function traduzir(erro: unknown): string {
  if (erro instanceof ErroDeMapeamento || erro instanceof ErroSemAcesso) return erro.message;
  return mensagemDeErro(erro);
}

// ---------------------------------------------------------------------
// Passo 3: o que o Portal achou na planilha
// ---------------------------------------------------------------------

export async function lerArquivoDeLancamentos(formData: FormData): Promise<Resultado<LeituraDoArquivo>> {
  const validado = esquemaArquivo.safeParse({
    contrato: formData.get("contrato"),
    mapeamentoId: formData.get("mapeamentoId") || undefined,
  });
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };

  try {
    await exigirPermissao("importacao", "criar");
    const contrato = await contratoParaImportar(validado.data.contrato);
    if (!contrato) return { ok: false, erro: "Contrato não encontrado. Recarregue a página e escolha de novo." };
    const arquivo = await arquivoDo(formData);
    const abas = await lerAbas(arquivo);

    const lidas = abas.map((aba) => {
      const cabecalho = ehAbaDoPlano(aba.nome) ? null : acharCabecalho(aba.linhas);
      const inicio = cabecalho ? cabecalho.linha : 0;
      const amostra: AbaDoArquivo["amostra"] = [];
      for (let i = inicio; i < aba.linhas.length && amostra.length <= LINHAS_DA_AMOSTRA; i++) {
        if ((aba.linhas[i] ?? []).some((c) => c !== null && c !== "")) amostra.push({ linha: i + 1, celulas: aba.linhas[i] });
      }
      return {
        aba,
        cabecalho,
        info: {
          nome: aba.nome,
          cabecalho,
          amostra,
          linhasComDado: aba.linhas.slice(inicio + (cabecalho ? 1 : 0)).filter((l) => l.some((c) => c !== null && c !== "")).length,
          ehPlano: ehAbaDoPlano(aba.nome),
          ignoradaPorPadrao: abaIgnoradaPorPadrao(aba.nome) || !cabecalho,
        } satisfies AbaDoArquivo,
      };
    });

    const salvos = await mapeamentosSalvos(contrato.contratanteId);
    const salvo = validado.data.mapeamentoId ? salvos.find((m) => m.id === validado.data.mapeamentoId) : salvos[0];
    const { mapeamento, colunasPerdidas } = sugerirMapeamento(
      lidas.map((l) => ({ nome: l.aba.nome, cabecalho: l.cabecalho, amostra: l.aba.linhas.slice(0, (l.cabecalho?.linha ?? 0) + 60) })),
      contrato.unidades,
      salvo?.mapeamento ?? null,
    );

    return {
      ok: true,
      dados: {
        arquivo: arquivo.name,
        abas: lidas.map((l) => l.info),
        colunas: colunasDasAbas(lidas),
        sugestao: mapeamento,
        colunasPerdidas,
        mapeamentoUsado: salvo ? { id: salvo.id, nome: salvo.nome } : null,
      },
    };
  } catch (erro) {
    return { ok: false, erro: traduzir(erro) };
  }
}

// ---------------------------------------------------------------------
// Passos 5 e 6: pré-visualizar (nada é gravado) e gravar
// ---------------------------------------------------------------------

async function preparar(formData: FormData) {
  const validado = esquemaImportacao.safeParse({ contrato: formData.get("contrato"), mapeamento: formData.get("mapeamento") });
  if (!validado.success) throw new ErroDeNegocio(primeiraMensagem(validado.error));
  const usuario = await exigirPermissao("importacao", "criar");
  const contrato = await contratoParaImportar(validado.data.contrato);
  if (!contrato) throw new ErroDeNegocio("Contrato não encontrado. Recarregue a página e escolha de novo.");
  const arquivo = await arquivoDo(formData);
  const [abas, banco] = await Promise.all([lerAbas(arquivo), estadoParaImportacao(contrato.id)]);
  const preparacao = prepararImportacao(abas, validado.data.mapeamento, banco);
  return { usuario, contrato, arquivo, preparacao };
}

export async function preVisualizarImportacao(formData: FormData): Promise<Resultado<PreVisualizacao>> {
  try {
    const { contrato, preparacao } = await preparar(formData);
    const { dados, ...resto } = preparacao;
    return {
      ok: true,
      dados: {
        ...resto,
        contrato: { numero: contrato.numero, cliente: contrato.cliente },
        aGravar: {
          lancamentos: dados.lancamentos.length,
          saldos: dados.saldos.length,
          contasDoPlano: dados.plano.reduce((n, c) => n + 1 + c.subcontas.length, 0),
        },
      },
    };
  } catch (erro) {
    return { ok: false, erro: traduzir(erro) };
  }
}

type RespostaDaGravacao = {
  rubricas_novas: number;
  fornecedores_novos: number;
  contas_novas: number;
  saldos_gravados: number;
  saldos_mes_fechado: unknown[];
  lancamentos_novos: number;
  pendentes_novos: number;
  transferencias_novas: number;
  ja_existiam: string[];
  mes_fechado: string[];
};

export async function gravarImportacao(formData: FormData): Promise<Resultado<RelatorioFinal>> {
  try {
    const { contrato, arquivo, preparacao } = await preparar(formData);
    const { dados } = preparacao;
    if (!dados.lancamentos.length && !dados.saldos.length && !preparacao.resumo.contasDoPlanoNovas.length) {
      return { ok: false, erro: "Não há nada novo para gravar: tudo o que a planilha traz já está no Portal, ou ficou de fora (veja a pré-visualização)." };
    }

    const supabase = await criarClienteServidor();
    const { data, error } = await supabase.rpc("importar_lancamentos", { p_contrato: contrato.id, p_dados: dados as unknown as Json });
    if (error) {
      if (error.code === "42501") return { ok: false, erro: "Você não pode importar lançamentos neste contrato." };
      if (error.code === "22023") return { ok: false, erro: `${error.message} Nada foi gravado.` };
      throw new Error(`${error.code} ${error.message}`);
    }
    const r = data as unknown as RespostaDaGravacao;

    // O que o banco disse por último vale: outra pessoa pode ter importado ou fechado o mês no meio.
    const existiam = new Set(r.ja_existiam);
    const fechados = new Set(r.mes_fechado);
    const linhas = preparacao.linhas.map((l): LinhaDoRelatorio => {
      if (l.chave && existiam.has(l.chave)) return { ...l, situacao: "ja_importada", motivo: null };
      if (l.chave && fechados.has(l.chave)) return { ...l, situacao: "mes_fechado", motivo: "o mês foi fechado antes da gravação" };
      return l;
    });

    await registrarAuditoria({
      acao: "importar",
      entidade: "lancamentos_conecta",
      detalhes: {
        origem: "tela",
        arquivo: arquivo.name,
        contrato_id: contrato.id,
        contratante_id: contrato.contratanteId,
        lancamentos_novos: r.lancamentos_novos,
        pendentes_novos: r.pendentes_novos,
        transferencias_novas: r.transferencias_novas,
        ja_existiam: r.ja_existiam.length,
        mes_fechado: r.mes_fechado.length,
        nao_lidas: preparacao.resumo.naoLidas,
        rubricas_novas: r.rubricas_novas,
        fornecedores_novos: r.fornecedores_novos,
        contas_novas: r.contas_novas,
        saldos_gravados: r.saldos_gravados,
        pessoas_anonimizadas: preparacao.resumo.pessoasAnonimizadas,
      },
    });

    revalidatePath("/admin/alimentacoes");
    revalidatePath("/admin/alimentacoes/fechamento");
    revalidatePath("/empresa");

    return {
      ok: true,
      dados: {
        contrato: { numero: contrato.numero, cliente: contrato.cliente },
        arquivo: arquivo.name,
        linhas,
        gravado: {
          lancamentosNovos: r.lancamentos_novos,
          pendentesNovos: r.pendentes_novos,
          transferenciasNovas: r.transferencias_novas,
          rubricasNovas: r.rubricas_novas,
          fornecedoresNovos: r.fornecedores_novos,
          contasNovas: r.contas_novas,
          saldosGravados: r.saldos_gravados,
          saldosForaPorMesFechado: r.saldos_mes_fechado.length,
        },
      },
    };
  } catch (erro) {
    return { ok: false, erro: traduzir(erro) };
  }
}

// ---------------------------------------------------------------------
// Passo 7: salvar o mapeamento, ligado ao cliente
// ---------------------------------------------------------------------

export async function salvarMapeamento(entrada: unknown): Promise<Resultado<{ id: string; nome: string }>> {
  const validado = esquemaSalvarMapeamento.safeParse(entrada);
  if (!validado.success) return { ok: false, erro: primeiraMensagem(validado.error) };
  const { contratante, nome, mapeamento } = validado.data;

  try {
    const usuario = await exigirPermissao("importacao", "criar");
    const supabase = await criarClienteServidor();

    // Mesmo nome (sem diferença de caixa) no mesmo cliente = atualizar, não duplicar.
    const existentes = await mapeamentosSalvos(contratante);
    const mesmo = existentes.find((m) => m.nome.trim().toLowerCase() === nome.toLowerCase());
    const json = mapeamento as unknown as Json;

    let id: string;
    if (mesmo) {
      const { error } = await supabase.from("mapeamentos_de_importacao").update({ nome, mapeamento: json }).eq("id", mesmo.id);
      if (error) throw new Error(error.message);
      id = mesmo.id;
    } else {
      const { data, error } = await supabase
        .from("mapeamentos_de_importacao")
        .insert({ org_id: usuario.orgId, contratante_id: contratante, nome, mapeamento: json, criado_por: usuario.id })
        .select("id")
        .single();
      if (error) {
        if (error.code === "42501") return { ok: false, erro: "Você não pode salvar mapeamento para este cliente." };
        if (error.code === "23505") return { ok: false, erro: "Já existe um mapeamento com esse nome para este cliente. Recarregue a página." };
        throw new Error(error.message);
      }
      id = data.id;
    }

    await registrarAuditoria({
      acao: mesmo ? "editar" : "criar",
      entidade: "mapeamentos_de_importacao",
      entidadeId: id,
      detalhes: { contratante_id: contratante, nome },
    });
    revalidatePath("/admin/importacao");
    return { ok: true, dados: { id, nome } };
  } catch (erro) {
    return { ok: false, erro: traduzir(erro) };
  }
}
