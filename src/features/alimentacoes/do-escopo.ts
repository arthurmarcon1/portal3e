import "server-only";

import { lerEmPaginas } from "@/lib/supabase/em-paginas";
import { criarClienteServidor } from "@/lib/supabase/server";

import { CAMPOS_DO_LANCAMENTO, type LancamentoDoEscopo } from "./resumo";

/**
 * Lançamentos conferidos do Conecta para quem é de fora da 3e: a empresa
 * (contratos do escopo) e o produtor (propriedades do escopo). Sai de
 * `lancamentos_conecta_do_escopo()` (0033), com lista explícita de colunas —
 * nunca de select em `lancamentos_conecta` (invariante 10).
 */
export async function lancamentosDoEscopo(): Promise<LancamentoDoEscopo[]> {
  const supabase = await criarClienteServidor();
  // Em páginas: a empresa com a Bica (951) e mais três fazendas passou das
  // 1.000 linhas do PostgREST, e os totais do ano saíam a menor, calados. Os
  // lançamentos de uma importação têm o mesmo `lancado_em`: o id desempata.
  const linhas = await lerEmPaginas((de, ate) =>
    supabase
      .rpc("lancamentos_conecta_do_escopo")
      .order("competencia", { ascending: false })
      .order("lancado_em", { ascending: false })
      .order("lancamento_id")
      .range(de, ate),
  );
  // Cópia campo a campo: coluna nova na função não passa daqui sem alguém
  // mexer na lista.
  return linhas.map((linha) => {
    const copia = Object.fromEntries(CAMPOS_DO_LANCAMENTO.map((c) => [c, linha[c]])) as LancamentoDoEscopo;
    copia.valor = Number(copia.valor);
    return copia;
  });
}
