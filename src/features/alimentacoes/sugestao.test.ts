import { describe, expect, it } from "vitest";

import { chaveDoFornecedor, frequencia, sugestaoDoFornecedor } from "./sugestao";

const historico = [
  { fornecedor: "Agropecuária Exemplo", rubrica_id: "r1", vezes: 18, de: 20 },
  { fornecedor: "Posto Inventado", rubrica_id: "inativa", vezes: 3, de: 3 },
];
const plano = [{ id: "r1", nome: "Insumos Veterinários › Vacinas" }];

describe("sugestaoDoFornecedor", () => {
  it("acha o fornecedor sem diferença de caixa e espaço", () => {
    expect(sugestaoDoFornecedor(historico, "  agropecuária   EXEMPLO ", plano)).toEqual({
      rubrica_id: "r1",
      rubrica: "Insumos Veterinários › Vacinas",
      vezes: 18,
      de: 20,
    });
  });

  it("fornecedor sem histórico, ou vazio: nada", () => {
    expect(sugestaoDoFornecedor(historico, "Novo Fornecedor", plano)).toBeNull();
    expect(sugestaoDoFornecedor(historico, "   ", plano)).toBeNull();
  });

  it("rubrica fora do plano do contrato não é sugerida", () => {
    expect(sugestaoDoFornecedor(historico, "Posto Inventado", plano)).toBeNull();
  });

  it("a frase diz em quantos dos últimos se repetiu", () => {
    expect(frequencia({ vezes: 18, de: 20 })).toBe("em 18 dos últimos 20 lançamentos dele");
    expect(frequencia({ vezes: 1, de: 1 })).toBe("no único lançamento dele");
    expect(chaveDoFornecedor(" A  b ")).toBe("a b");
  });
});
