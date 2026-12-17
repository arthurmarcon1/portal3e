import { describe, expect, it } from "vitest";

import { agruparPendencias, ondeResolver, quantasCoisas, type Pendencia } from "./pendencias";

const p = (tipo: Pendencia["tipo"], id: string): Pendencia => ({ tipo, id, descricao: "x", valor: 1, unidade: null, rubrica: null });

describe("pendências do mês", () => {
  const lista = [p("sem_fornecedor", "l1"), p("sem_conta_bancaria", "l1"), p("alimentacao_pendente", "a1")];

  it("agrupa na ordem da tela e esconde o grupo vazio", () => {
    expect(agruparPendencias(lista).map((g) => [g.tipo, g.itens.length])).toEqual([
      ["alimentacao_pendente", 1],
      ["sem_conta_bancaria", 1],
      ["sem_fornecedor", 1],
    ]);
  });

  it("o mesmo lançamento com duas pendências conta uma vez", () => {
    expect(quantasCoisas(lista)).toBe(2);
  });

  it("cada pendência leva para onde se resolve, com o caminho de volta", () => {
    expect(ondeResolver(p("alimentacao_pendente", "a1"), "/x")).toBe("/admin/alimentacoes/a1");
    expect(ondeResolver(p("sem_fornecedor", "l1"), "/admin/alimentacoes/fechamento?contrato=c&mes=2026-11-01")).toBe(
      "/admin/alimentacoes/lancamentos/l1?volta=%2Fadmin%2Falimentacoes%2Ffechamento%3Fcontrato%3Dc%26mes%3D2026-11-01",
    );
  });
});
