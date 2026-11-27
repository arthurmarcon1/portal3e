import { describe, expect, it } from "vitest";

import { chaveDaTela, telaOcultavel } from "./telas";

const TETO = {
  empresa: new Set(["pessoas", "contratos", "solicitacoes", "alimentacoes"]),
  contratante: new Set(["pessoas", "documentos", "alimentacoes"]),
};

describe("telas por contrato", () => {
  it("empresa e cliente escondem só o que está no teto do tipo", () => {
    expect(telaOcultavel("empresa", "alimentacoes", TETO)).toBe(true);
    expect(telaOcultavel("empresa", "documentos", TETO)).toBe(false);
    expect(telaOcultavel("contratante", "documentos", TETO)).toBe(true);
    expect(telaOcultavel("contratante", "financeiro", TETO)).toBe(false);
  });

  it("do funcionário, só os pedidos — nunca os documentos", () => {
    expect(telaOcultavel("funcionario", "solicitacoes", TETO)).toBe(true);
    expect(telaOcultavel("funcionario", "documentos", TETO)).toBe(false);
  });

  it("monta a chave público:módulo", () => {
    expect(chaveDaTela("contratante", "alimentacoes")).toBe("contratante:alimentacoes");
  });
});
