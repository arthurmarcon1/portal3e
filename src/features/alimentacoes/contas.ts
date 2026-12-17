import "server-only";

import { criarClienteServidor } from "@/lib/supabase/server";

import { CAMPOS_DAS_CONTAS, type MovimentoDaConta } from "./visao";

/**
 * Saldo de abertura e movimento por conta bancária do cliente, no contrato.
 * Sai de `contas_do_contrato()` (0047) — a empresa não lê as tabelas
 * (invariante 10). O contratante recebe lista vazia: não usa.
 */
export async function contasDoContrato(contrato: string): Promise<MovimentoDaConta[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("contas_do_contrato", { p_contrato: contrato });
  if (error) throw new Error(error.message);
  return (data ?? []).map((linha) => {
    const copia = Object.fromEntries(CAMPOS_DAS_CONTAS.map((c) => [c, linha[c]])) as MovimentoDaConta;
    return copia;
  });
}
