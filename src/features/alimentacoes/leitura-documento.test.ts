import { describe, expect, it } from "vitest";

import { VERSAO_EXTRACAO, type Extracao } from "./extracao";
import {
  comDocumento,
  dadosDoTextoDoPdf,
  interpretarRespostaDaVisao,
  origemDoTexto,
  resumoDoDocumento,
  SEM_DADOS,
  textoDoPdf,
} from "./leitura-documento";

describe("interpretarRespostaDaVisao", () => {
  it("lê o JSON, mesmo dentro de cerca de código", () => {
    const r = interpretarRespostaDaVisao(
      '```json\n{"fornecedor":"Agropecuária Teste","valor_total":1234.5,"data":"2026-11-05","numero":"000123","itens":["Ração 40kg","Sal mineral"]}\n```',
    );
    expect(r).toEqual({ fornecedor: "Agropecuária Teste", valor: 1234.5, data: "2026-11-05", numero: "000123", itens: ["Ração 40kg", "Sal mineral"] });
  });

  it("valor em texto brasileiro também vale", () => {
    expect(interpretarRespostaDaVisao('{"valor_total":"R$ 1.234,56"}').valor).toBe(1234.56);
  });

  it.each([
    ["valor negativo", '{"valor_total": -10}', "valor"],
    ["valor zero", '{"valor_total": 0}', "valor"],
    ["valor que não é número", '{"valor_total": "uns cem"}', "valor"],
    ["data impossível", '{"data": "2026-02-30"}', "data"],
    ["data por extenso", '{"data": "cinco de novembro"}', "data"],
  ] as const)("%s fica em branco — nunca um palpite", (_, json, campo) => {
    expect(interpretarRespostaDaVisao(json)[campo]).toBeNull();
  });

  it("resposta que não é JSON: tudo em branco", () => {
    expect(interpretarRespostaDaVisao("não consegui ler a imagem")).toEqual({ fornecedor: null, valor: null, data: null, numero: null, itens: [] });
  });

  it("data dd/mm/aaaa vira ISO", () => {
    expect(interpretarRespostaDaVisao('{"data":"05/11/2026"}').data).toBe("2026-11-05");
  });
});

describe("resumo e PDF", () => {
  it("o resumo diz o que não foi encontrado", () => {
    expect(resumoDoDocumento({ fornecedor: null, valor: 50, data: null, numero: null, itens: [] }, "foto")).toBe(
      "Lido da foto — Fornecedor: não encontrado. Total: R$ 50,00. Data: não encontrada.",
    );
  });

  it("texto do PDF limpo e no limite de 4.000", () => {
    expect(textoDoPdf(["a   b", "", "", "", "c"])).toBe("a b\n\nc");
    expect(textoDoPdf(["x".repeat(5000)])).toHaveLength(4000);
  });

  it("do texto do PDF, só o total com centavos e a data", () => {
    expect(dadosDoTextoDoPdf("Boleto\nVencimento 10/12/2026\nValor total R$ 1.500,00\nSubtotal 1.400,00")).toMatchObject({
      valor: 1500,
      data: "2026-12-10",
    });
    expect(dadosDoTextoDoPdf("sem valores aqui")).toMatchObject({ valor: null, data: null });
  });
});

describe("origemDoTexto", () => {
  it("nomeia cada origem para a equipe", () => {
    expect(origemDoTexto("manual")).toMatch(/digitado/);
    expect(origemDoTexto("pdf:texto")).toMatch(/PDF/);
    expect(origemDoTexto("whatsapp:legenda")).toMatch(/Legenda/);
    expect(origemDoTexto("groq-visao:modelo-x")).toMatch(/foto \(modelo-x\)/);
    expect(origemDoTexto("groq:whisper-large-v3")).toBe("Transcrição automática (whisper-large-v3).");
  });
});

describe("comDocumento", () => {
  const regras: Extracao = {
    versao: VERSAO_EXTRACAO,
    unidade_id: "u1",
    rubrica_id: null,
    descricao: "racao",
    valor: 12,
    competencia: "2026-10-01",
    faltou: ["rubrica"],
  };

  it("o total e a data do documento ganham das regras; fornecedor e número ficam guardados", () => {
    const r = comDocumento(regras, { fornecedor: "Agro X", valor: 1500, data: "2026-11-20", numero: "123", itens: [] }, true);
    expect(r).toMatchObject({ valor: 1500, competencia: "2026-11-01", faltou: ["rubrica"], unidade_id: "u1" });
    expect(r.documento).toEqual({ fornecedor: "Agro X", numero: "123", data: "2026-11-20" });
  });

  it("PDF sem total: valor e mês em branco, não o número que as regras acharem no texto", () => {
    const r = comDocumento(regras, SEM_DADOS, true);
    expect(r.valor).toBeNull();
    expect(r.competencia).toBeNull();
    expect(r.faltou).toEqual(["rubrica", "valor", "competencia"]);
  });

  it("foto sem total lido: vale o que a legenda disse", () => {
    const r = comDocumento(regras, SEM_DADOS, false);
    expect(r).toMatchObject({ valor: 12, competencia: "2026-10-01", faltou: ["rubrica"] });
  });
});
