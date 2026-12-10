import { describe, expect, it } from "vitest";

import { planoDoCliente, type RubricaDoPlano } from "./plano";

const r = (id: string, nome: string, extra: Partial<RubricaDoPlano> = {}): RubricaDoPlano => ({
  id,
  nome,
  palavras_chave: [],
  pai_id: null,
  contratante_id: null,
  ...extra,
});

const DA_ORG = [r("comb", "Combustível"), r("outras", "Outras"), r("gado", "Venda de gado")];
const BICA = "bica";
const DA_BICA = [
  r("bov", "Bovinos", { contratante_id: BICA, palavras_chave: ["boi"] }),
  r("vac", "Vacinas", { contratante_id: BICA, pai_id: "bov", palavras_chave: ["vacina"] }),
  r("sal", "Sal mineral", { contratante_id: BICA, pai_id: "bov" }),
  r("ener", "Energia elétrica", { contratante_id: BICA }),
];

describe("planoDoCliente", () => {
  it("cliente sem plano próprio usa as rubricas da organização, Outras por último", () => {
    expect(planoDoCliente([...DA_ORG, ...DA_BICA], "outro").map((o) => o.id)).toEqual(["comb", "gado", "outras"]);
    expect(planoDoCliente(DA_ORG, null).map((o) => o.id)).toEqual(["comb", "gado", "outras"]);
  });

  it("cliente com plano usa só o dele, e lança na subconta ou na conta sem filhas", () => {
    const plano = planoDoCliente([...DA_ORG, ...DA_BICA], BICA);
    expect(plano.map((o) => o.nome)).toEqual(["Bovinos › Sal mineral", "Bovinos › Vacinas", "Energia elétrica"]);
    expect(plano.find((o) => o.id === "vac")).toMatchObject({ conta: "Bovinos", palavras_chave: ["vacina", "boi"] });
    expect(plano.find((o) => o.id === "ener")?.conta).toBeNull();
  });

  it("subconta sem a pai (inativa) não aparece solta", () => {
    const semPai = DA_BICA.filter((x) => x.id !== "bov");
    expect(planoDoCliente(semPai, BICA).map((o) => o.id)).toEqual(["ener"]);
  });
});
