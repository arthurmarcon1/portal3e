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

/**
 * Meses fechados do contrato (0050), por `meses_fechados()`: só competência e
 * quando — quem fechou e os saldos conferidos ficam com a equipe interna.
 */
export async function mesesFechados(contrato: string): Promise<Map<string, string>> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("meses_fechados", { p_contrato: contrato });
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((m) => [m.competencia, m.fechado_em]));
}
