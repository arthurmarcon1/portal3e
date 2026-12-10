"use server";

import { z } from "zod";

import { TAMANHO_MAXIMO } from "@/features/documentos/arquivo-limites";
import { registrarAuditoria } from "@/lib/audit";
import { exigirPermissao } from "@/lib/auth/sessao";
import { mensagemDeErro, type Resultado } from "@/lib/erros";

import { telefoneMascarado, type MensagemRecebida } from "./mensagem";
import { receberMensagem, type Recebimento } from "./receber";

/**
 * Simulador do WhatsApp: a equipe manda, pelo admin, o mesmo que a Meta
 * mandaria — telefone de quem envia, áudio ou foto, legenda. Passa pelo mesmo
 * `receberMensagem` do webhook, com `canal = simulador`.
 *
 * A trava de números da prova de conceito não vale aqui: o arquivo é escolhido
 * por quem está logado, como no upload pela tela (docs/06). Quem simula fica
 * na auditoria; a alimentação fica em nome do dono do telefone, como ficaria
 * pelo WhatsApp.
 */

const esquema = z.object({
  telefone: z
    .string()
    .trim()
    .refine((t) => t.replace(/\D/g, "").length >= 10, "Informe o telefone de quem envia, com DDD."),
  legenda: z.string().trim().max(1000, "A legenda passa de 1.000 caracteres.").optional(),
});

export async function simularMensagem(formulario: FormData): Promise<Resultado<Recebimento>> {
  const validado = esquema.safeParse({
    telefone: formulario.get("telefone"),
    legenda: formulario.get("legenda") || undefined,
  });
  if (!validado.success) return { ok: false, erro: validado.error.issues[0]?.message ?? "Confira os campos." };

  const arquivo = formulario.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { ok: false, erro: "Escolha o áudio, a foto ou o PDF que o produtor mandaria." };
  }
  if (arquivo.size > TAMANHO_MAXIMO) return { ok: false, erro: "O arquivo passa de 7 MB. Use um áudio mais curto, uma foto menor ou o PDF em partes." };

  try {
    const quem = await exigirPermissao("alimentacoes", "criar");
    const conteudo = new Uint8Array(await arquivo.arrayBuffer());
    const mensagem: MensagemRecebida = {
      id: `simulador.${crypto.randomUUID()}`,
      de: validado.data.telefone,
      tipo: arquivo.type.startsWith("image/") ? "imagem" : arquivo.type === "application/pdf" ? "documento" : "audio",
      midiaId: "simulador",
      texto: validado.data.legenda ?? null,
    };

    const recebido = await receberMensagem(mensagem, { canal: "simulador", obterMidia: async () => conteudo });

    await registrarAuditoria({
      acao: "simular_whatsapp",
      entidade: "alimentacoes",
      entidadeId: recebido.alimentacaoId,
      usuarioId: quem.id,
      orgId: quem.orgId,
      detalhes: { situacao: recebido.situacao, de: telefoneMascarado(validado.data.telefone) },
    });
    return { ok: true, dados: recebido };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
}
