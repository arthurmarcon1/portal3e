/**
 * Lê uma consulta inteira, página por página.
 *
 * O PostgREST devolve no máximo `max_rows` linhas por chamada (1.000 aqui),
 * sem erro nem aviso: o resto some calado. Avança pelo que VEIO e só para na
 * página vazia — com `max_rows` menor que o pedido, "veio menos que o
 * pedido" não quer dizer "acabou".
 *
 * A consulta tem de ter ordem ESTÁVEL (com desempate por id): sem ela, duas
 * linhas empatadas podem trocar de lugar entre uma página e outra, e uma sai
 * repetida enquanto a outra some.
 */
export async function lerEmPaginas<T>(
  pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  porChamada = 1000,
): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; ) {
    const { data, error } = await pagina(de, de + porChamada - 1);
    if (error) throw new Error(error.message);
    if (!data?.length) return linhas;
    linhas.push(...data);
    de += data.length;
  }
}
