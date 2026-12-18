import { describe, expect, it } from "vitest";

import { resumirPrevistos, situacaoDoPrevisto, somarDias } from "./resumo";

const hoje = "2026-12-18";

describe("previstos", () => {
  it("vencido, vence hoje, a vencer e pago", () => {
    expect(situacaoDoPrevisto({ vencimento: "2026-12-17", valor: 1, sentido: "saida", status: "previsto" }, hoje)).toBe("vencido");
    expect(situacaoDoPrevisto({ vencimento: hoje, valor: 1, sentido: "saida", status: "previsto" }, hoje)).toBe("vence_hoje");
    expect(situacaoDoPrevisto({ vencimento: "2027-01-02", valor: 1, sentido: "saida", status: "previsto" }, hoje)).toBe("a_vencer");
    expect(situacaoDoPrevisto({ vencimento: "2026-12-01", valor: 1, sentido: "saida", status: "pago" }, hoje)).toBe("pago");
  });

  it("soma dias atravessando o ano", () => {
    expect(somarDias("2026-12-18", 30)).toBe("2027-01-17");
  });

  it("separa vencidos dos próximos 30 dias e ignora pagos e o que vem depois", () => {
    const r = resumirPrevistos(
      [
        { vencimento: "2026-12-10", valor: 100, sentido: "saida", status: "previsto" },
        { vencimento: "2026-12-11", valor: 40, sentido: "entrada", status: "previsto" },
        { vencimento: "2026-12-20", valor: 300, sentido: "saida", status: "previsto" },
        { vencimento: "2027-01-10", valor: 500, sentido: "entrada", status: "previsto" },
        { vencimento: "2027-03-01", valor: 999, sentido: "saida", status: "previsto" },
        { vencimento: "2026-12-05", valor: 77, sentido: "saida", status: "pago" },
      ],
      hoje,
    );
    expect(r).toEqual({ pagarVencido: 100, receberVencido: 40, pagar30: 300, receber30: 500, qtdVencidos: 2, saldo30: 200 });
  });
});
