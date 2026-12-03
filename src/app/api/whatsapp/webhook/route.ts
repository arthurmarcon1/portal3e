import { after } from "next/server";

import { baixarMidia, enviarTexto } from "@/features/whatsapp/cloud-api";
import { assinaturaValida, destinoDaResposta, mensagensDoWebhook, mesmoSegredo } from "@/features/whatsapp/mensagem";
import { receberMensagem } from "@/features/whatsapp/receber";

/**
 * Webhook da Cloud API do WhatsApp (Meta).
 *
 * Fora do proxy (`src/proxy.ts`): a Meta não tem sessão. A rota valida
 * sozinha (CLAUDE.md, invariante 9):
 * - GET: a Meta cadastra o webhook mandando `hub.verify_token`; só devolve o
 *   desafio se bater com `WHATSAPP_VERIFY_TOKEN`.
 * - POST: o corpo cru tem de vir assinado com `WHATSAPP_APP_SECRET`
 *   (`X-Hub-Signature-256`). Sem segredo configurado, recusa tudo.
 *
 * Responde 200 logo e processa depois (`after`): a Meta reenvia o que não
 * recebe 200 a tempo, e baixar + transcrever leva segundos. O reenvio que
 * escapar é barrado pelo `wamid` único em `alimentacoes`.
 */

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const ok =
    params.get("hub.mode") === "subscribe" &&
    mesmoSegredo(params.get("hub.verify_token"), process.env.WHATSAPP_VERIFY_TOKEN?.trim());
  if (!ok) return new Response("Token de verificação inválido.", { status: 403 });
  return new Response(params.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: Request) {
  const segredo = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!segredo) {
    console.error("[whatsapp] WHATSAPP_APP_SECRET não configurado — webhook recusado");
    return new Response("Webhook não configurado.", { status: 503 });
  }

  const corpo = await request.text();
  if (!assinaturaValida(corpo, request.headers.get("x-hub-signature-256"), segredo)) {
    return new Response("Assinatura inválida.", { status: 401 });
  }

  let json: unknown;
  try {
    json = JSON.parse(corpo);
  } catch {
    return new Response("ok", { status: 200 });
  }

  const mensagens = mensagensDoWebhook(json);
  if (mensagens.length) {
    after(async () => {
      for (const mensagem of mensagens) {
        try {
          const recebido = await receberMensagem(mensagem, { canal: "whatsapp", obterMidia: baixarMidia });
          if (recebido.resposta) await enviarTexto(destinoDaResposta(mensagem.de), recebido.resposta);
        } catch (erro) {
          console.error("[whatsapp] mensagem não processada", mensagem.id, erro);
        }
      }
    });
  }

  return new Response("ok", { status: 200 });
}
