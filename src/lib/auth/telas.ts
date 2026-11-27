import type { Modulo } from "./modulos";
import type { TipoUsuario } from "./rotas";

/**
 * Telas por contrato (0035) — o que um contrato pode esconder de cada público
 * de fora da 3e. Puro: a tela de Acessos e a Server Action usam a mesma regra
 * que `app.tela_ocultavel` aplica no banco.
 *
 * - empresa e contratante: o que estiver no teto do tipo (`tetos_de_permissao`);
 * - funcionário: só os pedidos. Os documentos dele nunca — é onde ele dá ciência.
 */

export const PUBLICOS_EXTERNOS = ["empresa", "contratante", "funcionario"] as const satisfies readonly TipoUsuario[];
export type PublicoExterno = (typeof PUBLICOS_EXTERNOS)[number];

export const ROTULOS_PUBLICO: Record<PublicoExterno, string> = {
  empresa: "Empresa",
  contratante: "Cliente",
  funcionario: "Funcionário",
};

/** Do funcionário, a única tela que o contrato pode esconder. */
export const OCULTAVEIS_DO_FUNCIONARIO: readonly Modulo[] = ["solicitacoes"];

/** `tetoPorTipo`: os módulos que aparecem no teto de cada tipo. */
export function telaOcultavel(
  publico: PublicoExterno,
  modulo: string,
  tetoPorTipo: Partial<Record<TipoUsuario, ReadonlySet<string>>>,
): boolean {
  if (publico === "funcionario") return (OCULTAVEIS_DO_FUNCIONARIO as readonly string[]).includes(modulo);
  return tetoPorTipo[publico]?.has(modulo) ?? false;
}

/** Chave de uma tela escondida: `contratante:alimentacoes`. */
export function chaveDaTela(publico: PublicoExterno, modulo: string): string {
  return `${publico}:${modulo}`;
}
