/**
 * O pedido como a empresa vê (0033, `pedidos_da_empresa`). Puro: o teste de
 * integração compara as colunas da função com esta lista.
 */

import type { Database } from "@/lib/supabase/types";

export type PedidoDaEmpresa = {
  solicitacao_id: string;
  protocolo: string;
  tipo: Database["public"]["Enums"]["tipo_solicitacao"];
  situacao: Database["public"]["Enums"]["status_solicitacao"];
  pessoa_nome: string | null;
  contrato_numero: string | null;
  unidade_nome: string | null;
  aberta_em: string;
  prazo: string | null;
  concluida_em: string | null;
};

/** Os campos de docs/02 — sem título, descrição nem anexo. */
export const CAMPOS_DO_PEDIDO = [
  "solicitacao_id",
  "protocolo",
  "tipo",
  "situacao",
  "pessoa_nome",
  "contrato_numero",
  "unidade_nome",
  "aberta_em",
  "prazo",
  "concluida_em",
] as const satisfies readonly (keyof PedidoDaEmpresa)[];
