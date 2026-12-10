import "server-only";

import { revalidatePath } from "next/cache";

import { lerOriginal } from "@/features/alimentacoes/leitura";
import { comDocumento } from "@/features/alimentacoes/leitura-documento";
import { ErroDeOriginal, validarOriginal } from "@/features/alimentacoes/original";
import { extrair, type Extracao } from "@/features/alimentacoes/extracao";
import { planoDoCliente } from "@/features/alimentacoes/plano";
import { hashDoArquivo } from "@/features/documentos/arquivo";
import { hojeEmBrasilia } from "@/features/documentos/funcionario";
import { registrarAuditoria } from "@/lib/audit";
import { criarClienteAdmin } from "@/lib/supabase/admin";

import { modoDaTrava, numerosPermitidos, telefoneCanonico, telefoneMascarado, type MensagemRecebida } from "./mensagem";
import { RESPOSTAS, respostaDeRecebido } from "./resposta";

/**
 * Uma mensagem do WhatsApp vira uma alimentação pendente do Conecta — o mesmo
 * registro do upload pela tela, com `canal` dizendo de onde veio. A equipe
 * confere em /admin/alimentacoes como sempre; daqui não sai lançamento.
 *
 * Por que `service_role`: quem chama é a Meta (ou o simulador do admin, em
 * nome do produtor), não uma sessão. Sem sessão a RLS não tem `auth.uid()`
 * para decidir nada, então as checagens que a policy faria moram aqui, em
 * ordem, e cada recusa responde ao produtor o que fazer:
 *
 * 1. reenvio da Meta (mesmo `wamid`) → ignora, sem responder de novo;
 * 2. trava da prova de conceito: no canal real, só os números de
 *    `WHATSAPP_NUMEROS_PERMITIDOS` (docs/06 — LGPD, áudio real de produtor
 *    não entra até decisão formal). Lista vazia = ninguém. Com
 *    `WHATSAPP_TRAVA=cadastro` (número próprio, prompt 5) a lista sai e a
 *    trava passa a ser o passo 3;
 * 3. o telefone tem de ser de UM usuário ativo do Portal;
 * 4. tipo contratante (o produtor) ou interno — funcionário e empresa não
 *    originam alimentação (docs/02);
 * 5. o escopo do usuário tem de levar a UM contrato ativo da organização dele.
 *
 * No canal real, toda recusa fica em `auditoria` (`recusar_whatsapp`), com o
 * telefone mascarado — é o registro de quem tentou e por que não entrou.
 *
 * O produtor só origina: a alimentação nasce `pendente` e quem confere é a
 * equipe, com `alimentacoes:editar` (docs/02).
 */

const BUCKET = "alimentacoes";

export type Canal = "whatsapp" | "simulador";

export type Recebimento = {
  situacao: "criada" | "repetida" | "recusada";
  /** O que responder ao produtor. Vazio = não responder (reenvio). */
  resposta: string;
  alimentacaoId: string | null;
};

const recusa = (resposta: string): Recebimento => ({ situacao: "recusada", resposta, alimentacaoId: null });

export async function receberMensagem(
  mensagem: MensagemRecebida,
  opcoes: { canal: Canal; obterMidia: (midiaId: string) => Promise<Uint8Array> },
): Promise<Recebimento> {
  const admin = criarClienteAdmin();
  const telefone = telefoneCanonico(mensagem.de);

  const recusar = async (motivo: string, resposta: string, quem?: { id: string; org_id: string }): Promise<Recebimento> => {
    if (opcoes.canal === "whatsapp") {
      await registrarAuditoria({
        acao: "recusar_whatsapp",
        entidade: "alimentacoes",
        entidadeId: null,
        usuarioId: quem?.id ?? null,
        orgId: quem?.org_id ?? null,
        detalhes: { motivo, telefone: telefoneMascarado(mensagem.de), tipo: mensagem.tipo, trava: modoDaTrava(process.env.WHATSAPP_TRAVA) },
      });
    }
    return recusa(resposta);
  };

  // 1. Reenvio.
  if (opcoes.canal === "whatsapp") {
    const { data: ja } = await admin.from("alimentacoes").select("id").eq("mensagem_externa_id", mensagem.id).maybeSingle();
    if (ja) return { situacao: "repetida", resposta: "", alimentacaoId: ja.id };
  }

  // 2. Trava da prova de conceito.
  if (
    opcoes.canal === "whatsapp" &&
    modoDaTrava(process.env.WHATSAPP_TRAVA) === "lista" &&
    !numerosPermitidos(process.env.WHATSAPP_NUMEROS_PERMITIDOS).has(telefone)
  ) {
    console.warn("[whatsapp] número fora da lista da prova de conceito", telefoneMascarado(mensagem.de));
    return recusar("fora_da_lista", RESPOSTAS.naoLiberado);
  }

  // 3. Quem é.
  const { data: candidatos, error: erroUsuarios } = await admin
    .from("usuarios")
    .select("id, org_id, tipo, status, telefone")
    .not("telefone", "is", null);
  if (erroUsuarios) throw new Error(erroUsuarios.message);
  const donos = (candidatos ?? []).filter((u) => u.status === "ativo" && telefoneCanonico(u.telefone) === telefone);
  if (donos.length !== 1) {
    if (donos.length > 1) console.warn("[whatsapp] telefone em mais de um usuário", telefoneMascarado(mensagem.de));
    return recusar(donos.length > 1 ? "telefone_repetido" : "numero_desconhecido", RESPOSTAS.numeroDesconhecido);
  }
  const usuario = donos[0];

  // 4. Que tipo de usuário.
  if (usuario.tipo !== "contratante" && usuario.tipo !== "interno") return recusar("tipo_de_usuario", RESPOSTAS.tipoDeUsuario, usuario);

  // 5. Em que contrato.
  const contexto = await contratoDoUsuario(usuario.id, usuario.org_id);
  if (contexto === "nenhum") return recusar("sem_contrato", RESPOSTAS.semContrato, usuario);
  if (contexto === "varios") return recusar("varios_contratos", RESPOSTAS.variosContratos, usuario);

  if (mensagem.tipo !== "audio" && mensagem.tipo !== "imagem" && mensagem.tipo !== "documento") {
    return recusar("tipo_de_mensagem", RESPOSTAS.oQueMandar, usuario);
  }
  if (!mensagem.midiaId) return recusar("sem_midia", RESPOSTAS.arquivoInvalido, usuario);

  // O original.
  let conteudo: Uint8Array;
  try {
    conteudo = await opcoes.obterMidia(mensagem.midiaId);
  } catch (erro) {
    if (erro instanceof ErroDeOriginal && erro.motivo === "grande") return recusar("arquivo_grande", RESPOSTAS.arquivoGrande, usuario);
    console.error("[whatsapp] mídia não baixou", erro);
    return recusa(RESPOSTAS.falha);
  }
  let original;
  try {
    original = validarOriginal(conteudo);
  } catch (erro) {
    if (erro instanceof ErroDeOriginal) {
      return erro.motivo === "grande"
        ? recusar("arquivo_grande", RESPOSTAS.arquivoGrande, usuario)
        : recusar("arquivo_invalido", RESPOSTAS.arquivoInvalido, usuario);
    }
    throw erro;
  }

  // O texto: transcrição do áudio; leitura da foto (visão, se ligada) ou do
  // PDF; e a legenda. Falha de leitura não impede guardar — a equipe digita.
  const { texto, dados } = await lerOriginal(conteudo, original, original.tipo === "audio" ? null : mensagem.texto);

  const sugestao = texto ? await sugerir(texto.texto, contexto, usuario.org_id) : null;
  if (sugestao && dados) {
    sugestao.extracao = comDocumento(sugestao.extracao, dados, original.tipo === "documento");
    sugestao.entendido.valor = sugestao.extracao.valor;
    sugestao.entendido.competencia = sugestao.extracao.competencia;
  }

  // Guarda e grava.
  const id = crypto.randomUUID();
  const caminho = `${usuario.org_id}/${hojeEmBrasilia().slice(0, 4)}/${id}.${original.extensao}`;
  const { error: erroUpload } = await admin.storage
    .from(BUCKET)
    .upload(caminho, conteudo, { contentType: original.mime, upsert: false });
  if (erroUpload) {
    console.error("[whatsapp] upload falhou", erroUpload.message);
    return recusa(RESPOSTAS.falha);
  }

  const { error } = await admin.from("alimentacoes").insert({
    id,
    org_id: usuario.org_id,
    contrato_id: contexto.contratoId,
    tipo: original.tipo,
    arquivo_path: caminho,
    arquivo_mime: original.mime,
    arquivo_bytes: conteudo.byteLength,
    arquivo_hash: hashDoArquivo(conteudo),
    enviada_por: usuario.id,
    transcricao: texto?.texto ?? null,
    transcricao_origem: texto?.origem ?? null,
    extracao: sugestao?.extracao ?? null,
    canal: opcoes.canal,
    mensagem_externa_id: opcoes.canal === "whatsapp" ? mensagem.id : null,
  });
  if (error) {
    await admin.storage.from(BUCKET).remove([caminho]);
    // Duas entregas da mesma mensagem ao mesmo tempo: a outra gravou.
    if (error.code === "23505") return { situacao: "repetida", resposta: "", alimentacaoId: null };
    console.error("[whatsapp] insert falhou", error.code, error.message);
    return recusa(RESPOSTAS.falha);
  }

  await registrarAuditoria({
    acao: "criar",
    entidade: "alimentacoes",
    entidadeId: id,
    usuarioId: usuario.id,
    orgId: usuario.org_id,
    detalhes: {
      canal: opcoes.canal,
      tipo: original.tipo,
      bytes: conteudo.byteLength,
      transcricao: texto?.origem ?? null,
      contrato_id: contexto.contratoId,
    },
  });
  try {
    revalidatePath("/admin/alimentacoes");
  } catch {
    // Fora de uma requisição do Next (teste de integração) não há cache a revalidar.
  }

  return {
    situacao: "criada",
    resposta: respostaDeRecebido(original.tipo === "foto" ? "imagem" : original.tipo, sugestao?.entendido ?? null),
    alimentacaoId: id,
  };
}

type Contexto = { contratoId: string; unidadesDoUsuario: string[] };

/**
 * O contrato da alimentação sai do escopo do usuário: contrato direto, ou o
 * contrato da propriedade (unidade) dele. Interno sem escopo alcança tudo — e
 * por isso não dá para saber em qual lançar.
 */
async function contratoDoUsuario(usuarioId: string, orgId: string): Promise<Contexto | "nenhum" | "varios"> {
  const admin = criarClienteAdmin();
  const { data: escopos, error } = await admin
    .from("usuario_escopos")
    .select("contrato_id, unidade_id")
    .eq("usuario_id", usuarioId);
  if (error) throw new Error(error.message);
  if (!escopos?.length) return "nenhum";

  const unidades = escopos.flatMap((e) => (e.unidade_id ? [e.unidade_id] : []));
  const diretos = escopos.flatMap((e) => (e.contrato_id ? [e.contrato_id] : []));
  const viaUnidade = unidades.length
    ? ((await admin.from("contrato_unidades").select("contrato_id").in("unidade_id", unidades)).data ?? []).map((c) => c.contrato_id)
    : [];

  const candidatos = [...new Set([...diretos, ...viaUnidade])];
  if (!candidatos.length) return "nenhum";
  const { data: ativos, error: erroContratos } = await admin
    .from("contratos")
    .select("id")
    .in("id", candidatos)
    .eq("org_id", orgId)
    .eq("status", "ativo");
  if (erroContratos) throw new Error(erroContratos.message);
  if (!ativos?.length) return "nenhum";
  if (ativos.length > 1) return "varios";
  return { contratoId: ativos[0].id, unidadesDoUsuario: unidades };
}

/**
 * A mesma extração por regras do upload pela tela. Se o texto não citou a
 * propriedade e o produtor só tem uma no contrato, é ela — ele está falando
 * da própria fazenda.
 */
async function sugerir(
  texto: string,
  contexto: Contexto,
  orgId: string,
): Promise<{ extracao: Extracao; entendido: { rubrica: string | null; unidade: string | null; valor: number | null; competencia: string | null } }> {
  const admin = criarClienteAdmin();
  const [todas, vinculos, contrato] = await Promise.all([
    admin
      .from("rubricas")
      .select("id, nome, palavras_chave, pai_id, contratante_id")
      .eq("org_id", orgId)
      .eq("status", "ativo"),
    admin.from("contrato_unidades").select("unidades(id, nome)").eq("contrato_id", contexto.contratoId),
    admin.from("contratos").select("contratante_id").eq("id", contexto.contratoId).maybeSingle(),
  ]);
  if (todas.error) throw new Error(todas.error.message);
  if (vinculos.error) throw new Error(vinculos.error.message);
  if (contrato.error) throw new Error(contrato.error.message);
  // O plano do cliente do contrato (0042), como na conferência pela tela.
  const rubricas = { data: planoDoCliente(todas.data ?? [], contrato.data?.contratante_id ?? null) };
  const unidades = (vinculos.data ?? []).flatMap((v) => (v.unidades ? [{ id: v.unidades.id, nome: v.unidades.nome }] : []));

  const extracao = extrair(texto, {
    rubricas: rubricas.data ?? [],
    unidades,
    hoje: new Date(`${hojeEmBrasilia()}T12:00:00Z`),
  });

  // Escopo no contrato inteiro (o cliente, como a Prefeitura) e o contrato
  // com um local só: é ele. Continua sendo sugestão — a equipe confere.
  const daPropria = unidades.filter((u) => contexto.unidadesDoUsuario.includes(u.id));
  const unicaPossivel = daPropria.length === 1 ? daPropria[0] : unidades.length === 1 ? unidades[0] : null;
  if (!extracao.unidade_id && unicaPossivel) {
    extracao.unidade_id = unicaPossivel.id;
    extracao.faltou = extracao.faltou.filter((f) => f !== "cliente");
  }

  return {
    extracao,
    entendido: {
      rubrica: (rubricas.data ?? []).find((r) => r.id === extracao.rubrica_id)?.nome ?? null,
      unidade: unidades.find((u) => u.id === extracao.unidade_id)?.nome ?? null,
      valor: extracao.valor,
      competencia: extracao.competencia,
    },
  };
}
