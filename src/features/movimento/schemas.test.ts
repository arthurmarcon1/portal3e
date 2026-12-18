import { describe, expect, it } from "vitest";

import { esquemaEdicaoDeLancamento, esquemaFornecedor, esquemaMovimento, esquemaPagamento, esquemaTransferencia } from "./schemas";

const ID = "11111111-1111-4111-8111-111111111111";
const OUTRO = "22222222-2222-4222-8222-222222222222";

describe("formulários do Conecta", () => {
  it("pagar sem o campo da conta do plano (o previsto já tem uma) passa", () => {
    expect(esquemaPagamento.parse({ previsto: ID, data: "2026-12-18", valor: "1.234,50", conta_bancaria: "" })).toEqual({
      previsto: ID,
      data: "2026-12-18",
      valor: 1234.5,
      rubrica: undefined,
      conta_bancaria: undefined,
    });
  });

  it("o que já aconteceu exige conta do plano; o previsto, não", () => {
    const base = { contrato: ID, sentido: "saida", data: "2026-12-18", valor: "10", descricao: "luz" };
    expect(esquemaMovimento.safeParse({ ...base, tipo: "realizado" }).success).toBe(false);
    expect(esquemaMovimento.safeParse({ ...base, tipo: "previsto" }).success).toBe(true);
  });

  it.each(["", "0", "abc", "-5"])("valor %j é recusado com mensagem em português", (valor) => {
    const r = esquemaEdicaoDeLancamento.safeParse({ lancamento: ID, valor, descricao: "luz" });
    expect(r.error?.issues[0].message).toMatch(/valor/i);
  });

  it("transferência para a mesma conta não passa", () => {
    const t = { contrato: ID, data: "2026-12-18", valor: "10", origem: ID };
    expect(esquemaTransferencia.safeParse({ ...t, destino: ID }).success).toBe(false);
    expect(esquemaTransferencia.safeParse({ ...t, destino: OUTRO }).success).toBe(true);
  });

  it("documento do fornecedor guarda só os números", () => {
    expect(esquemaFornecedor.parse({ contrato: ID, nome: "Posto", documento: "12.345.678/0001-90" }).documento).toBe("12345678000190");
    expect(esquemaFornecedor.parse({ contrato: ID, nome: "Posto" }).documento).toBeNull();
    expect(esquemaFornecedor.safeParse({ contrato: ID, nome: "Posto", documento: "123" }).success).toBe(false);
  });
});
