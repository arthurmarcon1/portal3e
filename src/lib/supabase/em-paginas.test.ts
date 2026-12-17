import { describe, expect, it } from "vitest";

import { lerEmPaginas } from "./em-paginas";

/** Um "PostgREST" de mentira com `max_rows`, para provar só a paginação. */
function servidor(total: number, maxRows: number) {
  const linhas = Array.from({ length: total }, (_, i) => i);
  const pedidos: [number, number][] = [];
  const pagina = async (de: number, ate: number) => {
    pedidos.push([de, ate]);
    return { data: linhas.slice(de, Math.min(ate + 1, de + maxRows)), error: null };
  };
  return { pagina, pedidos };
}

describe("lerEmPaginas", () => {
  it("passa do teto de 1.000 linhas sem perder nenhuma", async () => {
    const { pagina } = servidor(1028, 1000);
    const lidas = await lerEmPaginas(pagina);
    expect(lidas).toHaveLength(1028);
    expect(new Set(lidas).size).toBe(1028);
  });

  it("com teto menor que o pedido, não confunde página curta com fim", async () => {
    const { pagina, pedidos } = servidor(1028, 300);
    expect(await lerEmPaginas(pagina)).toHaveLength(1028);
    expect(pedidos.map(([de]) => de)).toEqual([0, 300, 600, 900, 1028]);
  });

  it("consulta vazia: uma chamada só", async () => {
    const { pagina, pedidos } = servidor(0, 1000);
    expect(await lerEmPaginas(pagina)).toEqual([]);
    expect(pedidos).toHaveLength(1);
  });

  it("erro do banco sobe, não vira lista pela metade", async () => {
    await expect(lerEmPaginas(async () => ({ data: null, error: { message: "falhou" } }))).rejects.toThrow("falhou");
  });
});
