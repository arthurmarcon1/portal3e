import "server-only";

import { CAMPOS_DO_QUADRO, type PessoaDoQuadro } from "@/features/contratante/quadro";
import { criarClienteServidor } from "@/lib/supabase/server";

import { CAMPOS_DO_PEDIDO, type PedidoDaEmpresa } from "./pedidos";

/**
 * Consultas da área da empresa (0033). Client do usuário, sempre: quem
 * recorta é o banco. A empresa não lê `pessoas` nem `solicitacoes` direto —
 * as funções devolvem só as colunas de docs/02 ("Empresa").
 */

export async function quadroDaEmpresa(): Promise<PessoaDoQuadro[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("quadro_da_empresa");
  if (error) throw new Error(error.message);
  return (data ?? []).map(
    (linha) => Object.fromEntries(CAMPOS_DO_QUADRO.map((c) => [c, linha[c]])) as PessoaDoQuadro,
  );
}

export async function pedidosDaEmpresa(): Promise<PedidoDaEmpresa[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase.rpc("pedidos_da_empresa");
  if (error) throw new Error(error.message);
  return (data ?? []).map(
    (linha) => Object.fromEntries(CAMPOS_DO_PEDIDO.map((c) => [c, linha[c]])) as PedidoDaEmpresa,
  );
}

export type Propriedade = {
  id: string;
  nome: string;
  cidade: string | null;
  uf: string | null;
  cliente: string;
  contrato_id: string;
  contrato_numero: string;
  /** Contratante de demonstração (0051): fora dos números e do destaque. */
  demonstracao: boolean;
};

/**
 * Clientes e propriedades: a estrutura comercial do escopo. A RLS de
 * `contratos` e `unidades` já recorta pelo escopo da empresa.
 */
export async function propriedadesDaEmpresa(): Promise<Propriedade[]> {
  const supabase = await criarClienteServidor();
  const { data, error } = await supabase
    .from("contratos")
    .select("id, numero, contratantes(nome, demonstracao), contrato_unidades(unidades(id, nome, cidade, uf))")
    .eq("status", "ativo")
    .order("numero");
  if (error) throw new Error(error.message);

  return (data ?? [])
    .flatMap((c) =>
      (c.contrato_unidades ?? []).flatMap((cu) =>
        cu.unidades
          ? [
              {
                id: cu.unidades.id,
                nome: cu.unidades.nome,
                cidade: cu.unidades.cidade,
                uf: cu.unidades.uf,
                cliente: c.contratantes?.nome ?? "—",
                contrato_id: c.id,
                contrato_numero: c.numero,
                demonstracao: c.contratantes?.demonstracao ?? false,
              },
            ]
          : [],
      ),
    )
    .sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
}
