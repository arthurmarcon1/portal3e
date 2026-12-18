import { describe, expect, it } from "vitest";

import { escreverReais, lerReais } from "./dinheiro";

describe("lerReais", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["1234,56", 1234.56],
    ["1234.56", 1234.56],
    ["1.500", 1500],
    ["1.234.567", 1234567],
    ["R$ 50", 50],
    ["0,5", 0.5],
    ["-1.200,00", -1200],
  ])("%s vira %d", (texto, valor) => expect(lerReais(texto)).toBe(valor));

  it.each(["", "abc", "1,2,3", "12.34.5", ",", "10-2"])("%s não é valor", (texto) => expect(lerReais(texto)).toBeNull());

  it("vai e volta", () => expect(lerReais(escreverReais(1234567.8))).toBe(1234567.8));
});
