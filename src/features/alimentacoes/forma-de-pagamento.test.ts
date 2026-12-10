import { describe, expect, it } from "vitest";

import { normalizarFormaDePagamento } from "./forma-de-pagamento";

describe("normalizarFormaDePagamento", () => {
  it.each([
    ["PIX", "pix"],
    ["Pix", "pix"],
    ["pix ", "pix"],
    ["TED", "ted"],
    ["Ted", "ted"],
    ["ted", "ted"],
    ["Cartão", "cartao"],
    ["cartão", "cartao"],
    ["Boleto", "boleto"],
    ["Dinheiro", "dinheiro"],
    ["Bankline", "bankline"],
    ["Saque", "saque"],
  ])("%s → %s", (texto, forma) => {
    expect(normalizarFormaDePagamento(texto)).toEqual({ forma, chequeNumero: null });
  });

  it.each([
    ["cheque nº 0028", "0028"],
    ["Cheque n° 0031", "0031"],
    ["cheque 0042", "0042"],
    ["Cheque no. 15", "15"],
  ])("%s vira cheque com o número à parte", (texto, numero) => {
    expect(normalizarFormaDePagamento(texto)).toEqual({ forma: "cheque", chequeNumero: numero });
  });

  it("cheque sem número fica sem número", () => {
    expect(normalizarFormaDePagamento("Cheque")).toEqual({ forma: "cheque", chequeNumero: null });
  });

  it.each([[""], ["   "], [null], [undefined], ["permuta"]])("não reconhece %j: devolve null, não chuta", (texto) => {
    expect(normalizarFormaDePagamento(texto)).toBeNull();
  });
});
