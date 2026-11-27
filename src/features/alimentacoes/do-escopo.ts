import "server-only";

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
  const { data, error } = await supabase.rpc("lancamentos_conecta_do_escopo");
  if (error) throw new Error(error.message);
  // Cópia campo a campo: coluna nova na função não passa daqui sem alguém
  // mexer na lista.
  return (data ?? []).map((linha) => {
    const copia = Object.fromEntries(CAMPOS_DO_LANCAMENTO.map((c) => [c, linha[c]])) as LancamentoDoEscopo;
    copia.valor = Number(copia.valor);
    return copia;
  });
}
