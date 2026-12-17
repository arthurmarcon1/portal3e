import { describe, expect, it } from "vitest";

import { diferenca, lerReais, motivosParaNaoFechar } from "./fechar";

describe("lerReais", () => {
  it.each([
    ["42.627,44", 42627.44],
    ["-65.776,03", -65776.03],
    ["−1.027,82", -1027.82],
    ["R$ 132,29", 132.29],
    ["150000", 150000],
    ["150.000", 150000],
    ["132.29", 132.29],
    ["0", 0],
  ])("%s → %s", (texto, valor) => {
    expect(lerReais(texto)).toBe(valor);
  });

  it.each(["", "  ", "abc", "1,2,3", "12.3456"])("%j é ilegível", (texto) => {
    expect(lerReais(texto)).toBeNull();
  });
});

describe("diferenca", () => {
  it("em centavos, sem ruído de ponto flutuante", () => {
    expect(diferenca(0.1 + 0.2, 0.3)).toBe(0);
    expect(diferenca(43015.44, 42627.44)).toBe(-38800);
  });
});

describe("motivosParaNaoFechar", () => {
  it("fecha sem pendência e com todo extrato batendo", () => {
    expect(motivosParaNaoFechar(0, [{ conta: "Caixa", calculado: 132.29, extrato: 132.29 }])).toEqual([]);
    expect(motivosParaNaoFechar(0, [])).toEqual([]);
  });

  it("diz cada coisa que falta", () => {
    expect(
      motivosParaNaoFechar(2, [
        { conta: "Santander", calculado: 43015.44, extrato: 42627.44 },
        { conta: "Caixa", calculado: 132.29, extrato: null },
        { conta: "Nova", calculado: null, extrato: 10 },
      ]),
    ).toEqual([
      "Há 2 pendências no mês.",
      "Santander: o extrato não bate com o calculado.",
      "Caixa: falta o saldo do extrato.",
      "Nova: sem saldo de abertura informado, não há saldo calculado.",
    ]);
  });
});
