import { describe, expect, it } from "vitest";

import { RESPOSTAS, respostaDeRecebido } from "./resposta";

describe("respostaDeRecebido", () => {
  it("repete o que entendeu e diz que a equipe confere", () => {
    // O formatador de moeda põe espaço não separável depois do "R$".
    expect(
      respostaDeRecebido("audio", {
        rubrica: "Combustível",
        unidade: "Estância Aurora",
        valor: 320,
        competencia: "2026-11-01",
      }).replace(/\u00a0/g, " "),
    ).toBe(
      "Recebi seu áudio.\nEntendi: Combustível · R$ 320,00 · Estância Aurora · novembro de 2026.\nA equipe da 3e confere antes de lançar.",
    );
  });

  it("diz o que faltou, em português", () => {
    const texto = respostaDeRecebido("imagem", { rubrica: "Frete", unidade: null, valor: null, competencia: "2026-11-01" });
    expect(texto).toContain("Recebi sua foto.");
    expect(texto).toContain("Não entendi a propriedade e o valor");
  });

  it("sem texto para entender (foto sem legenda, transcrição desligada): só confirma que guardou", () => {
    expect(respostaDeRecebido("imagem", null)).toBe(
      "Recebi sua foto e guardei. A equipe da 3e vai ver e conferir antes de lançar.",
    );
  });

  it("PDF: diz que recebeu o PDF", () => {
    expect(respostaDeRecebido("documento", null)).toContain("Recebi seu PDF e guardei.");
  });

  it("arquivo grande: diz o limite e o que fazer", () => {
    expect(RESPOSTAS.arquivoGrande).toContain("7 MB");
    expect(RESPOSTAS.oQueMandar).toMatch(/PDF/);
    expect(RESPOSTAS.oQueMandar).toMatch(/Planilha não entra/);
  });

  it("nunca diz que lançou", () => {
    const texto = respostaDeRecebido("audio", { rubrica: "Frete", unidade: "X", valor: 1, competencia: "2026-11-01" });
    expect(texto).not.toMatch(/lancei|lançado|foi lançad/i);
  });
});
