import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
  assinaturaValida,
  destinoDaResposta,
  mensagensDoWebhook,
  mesmoSegredo,
  modoDaTrava,
  numerosPermitidos,
  telefoneCanonico,
  telefoneMascarado,
} from "./mensagem";

// Números fictícios (DDD 55, faixa 99900-…), nenhum real.

describe("telefoneCanonico", () => {
  it("cadastro com máscara e o 'from' da Meta viram o mesmo número", () => {
    expect(telefoneCanonico("(55) 99900-1234")).toBe("55999001234");
    expect(telefoneCanonico("5555999001234")).toBe("55999001234");
    expect(telefoneCanonico("+55 55 99900 1234")).toBe("55999001234");
  });

  it("acrescenta o nono dígito em celular antigo, como a Meta às vezes manda", () => {
    expect(telefoneCanonico("555599001234")).toBe("55999001234");
    expect(telefoneCanonico("5599001234")).toBe("55999001234");
  });

  it("não inventa nono dígito em fixo", () => {
    expect(telefoneCanonico("555533001234")).toBe("5533001234");
  });

  it("vazio fica vazio", () => {
    expect(telefoneCanonico(null)).toBe("");
    expect(telefoneCanonico("")).toBe("");
  });

  it("máscara mostra só DDD e final", () => {
    expect(telefoneMascarado("5555999001234")).toBe("(55) •••••-1234");
  });
});

describe("modoDaTrava", () => {
  it("só a palavra exata liga o modo por cadastro", () => {
    expect(modoDaTrava("cadastro")).toBe("cadastro");
    expect(modoDaTrava(" Cadastro ")).toBe("cadastro");
  });

  it("ausente, vazio ou com erro de digitação: continua a lista (erra para o lado fechado)", () => {
    expect(modoDaTrava(undefined)).toBe("lista");
    expect(modoDaTrava("")).toBe("lista");
    expect(modoDaTrava("cadastros")).toBe("lista");
    expect(modoDaTrava("aberto")).toBe("lista");
  });
});

describe("numerosPermitidos", () => {
  it("lê a lista do env em qualquer formato e ignora lixo", () => {
    const lista = numerosPermitidos("5555999001234, (55) 99900-5678;abc");
    expect([...lista].sort()).toEqual(["55999001234", "55999005678"]);
  });

  it("sem lista, ninguém", () => {
    expect(numerosPermitidos(undefined).size).toBe(0);
    expect(numerosPermitidos("  ").size).toBe(0);
  });
});

describe("assinatura da Meta", () => {
  const corpo = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
  const assinar = (texto: string, segredo: string) =>
    `sha256=${createHmac("sha256", segredo).update(texto, "utf8").digest("hex")}`;

  it("aceita o corpo assinado com o segredo do app", () => {
    expect(assinaturaValida(corpo, assinar(corpo, "segredo-de-teste"), "segredo-de-teste")).toBe(true);
  });

  it("recusa segredo errado, corpo mexido, cabeçalho ausente ou sem segredo configurado", () => {
    expect(assinaturaValida(corpo, assinar(corpo, "outro"), "segredo-de-teste")).toBe(false);
    expect(assinaturaValida(`${corpo} `, assinar(corpo, "segredo-de-teste"), "segredo-de-teste")).toBe(false);
    expect(assinaturaValida(corpo, null, "segredo-de-teste")).toBe(false);
    expect(assinaturaValida(corpo, assinar(corpo, "segredo-de-teste"), undefined)).toBe(false);
    expect(assinaturaValida(corpo, "sha256=abc", "segredo-de-teste")).toBe(false);
  });

  it("token de verificação compara exato", () => {
    expect(mesmoSegredo("abc", "abc")).toBe(true);
    expect(mesmoSegredo("abc", "abd")).toBe(false);
    expect(mesmoSegredo("abc", undefined)).toBe(false);
    expect(mesmoSegredo(null, "abc")).toBe(false);
  });
});

describe("mensagensDoWebhook", () => {
  const webhook = (mensagens: unknown[], extra: Record<string, unknown> = {}) => ({
    object: "whatsapp_business_account",
    entry: [{ id: "1", changes: [{ field: "messages", value: { messaging_product: "whatsapp", messages: mensagens, ...extra } }] }],
  });

  it("lê áudio, foto com legenda e texto", () => {
    const lidas = mensagensDoWebhook(
      webhook([
        { id: "wamid.A", from: "5555999001234", type: "audio", audio: { id: "midia-1", mime_type: "audio/ogg; codecs=opus" } },
        { id: "wamid.B", from: "5555999001234", type: "image", image: { id: "midia-2", caption: " gasolina 320 " } },
        { id: "wamid.C", from: "5555999001234", type: "text", text: { body: "oi" } },
      ]),
    );
    expect(lidas).toEqual([
      { id: "wamid.A", de: "5555999001234", tipo: "audio", midiaId: "midia-1", texto: null },
      { id: "wamid.B", de: "5555999001234", tipo: "imagem", midiaId: "midia-2", texto: "gasolina 320" },
      { id: "wamid.C", de: "5555999001234", tipo: "texto", midiaId: null, texto: "oi" },
    ]);
  });

  it("PDF vira documento, com a legenda; planilha não (vai pela importação)", () => {
    const lidas = mensagensDoWebhook(
      webhook([
        { id: "wamid.P", from: "1", type: "document", document: { id: "midia-3", mime_type: "application/pdf", caption: "nota da ração" } },
        {
          id: "wamid.X",
          from: "1",
          type: "document",
          document: { id: "midia-4", mime_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
        },
      ]),
    );
    expect(lidas[0]).toEqual({ id: "wamid.P", de: "1", tipo: "documento", midiaId: "midia-3", texto: "nota da ração" });
    expect(lidas[1].tipo).toBe("outro");
  });

  it("aviso de entrega (statuses) não é mensagem", () => {
    expect(mensagensDoWebhook(webhook([], { messages: undefined, statuses: [{ id: "x", status: "read" }] }))).toEqual([]);
  });

  it("figurinha, localização etc. viram 'outro' — a resposta explica o que mandar", () => {
    expect(mensagensDoWebhook(webhook([{ id: "wamid.D", from: "1", type: "sticker", sticker: { id: "s" } }]))[0].tipo).toBe("outro");
  });

  it("corpo estranho não lança: devolve nada", () => {
    expect(mensagensDoWebhook(null)).toEqual([]);
    expect(mensagensDoWebhook({ entry: "x" })).toEqual([]);
    expect(mensagensDoWebhook(webhook([{ sem: "id" }]))).toEqual([]);
  });
});

describe("destinoDaResposta", () => {
  it("celular do Brasil sem o nono dígito volta com ele (senão a Meta recusa: 131030)", () => {
    expect(destinoDaResposta("555599900001")).toBe("5555999900001");
  });

  it("celular do Brasil já com o nono dígito fica igual", () => {
    expect(destinoDaResposta("5555999900001")).toBe("5555999900001");
  });

  it("número de fora do Brasil não é mexido", () => {
    expect(destinoDaResposta("16315551181")).toBe("16315551181");
  });

  it("fixo do Brasil (começa em 2–5) não ganha 9", () => {
    expect(destinoDaResposta("555532123456")).toBe("555532123456");
  });
});
