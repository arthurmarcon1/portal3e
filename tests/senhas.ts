import { readFileSync } from "node:fs";

/**
 * Senha das personas para os testes de integração.
 *
 * No Supabase local (CI, `npm test` com Docker) é a do seed. No projeto dev
 * da nuvem as contas de demonstração ganharam senha própria, uma por conta
 * (higiene antes de dado real, 2026-12-13): o arquivo fica FORA do git e o
 * caminho vem de `PORTAL3E_SENHAS` (no `.env.local`). Conta que não está no
 * arquivo — as que o próprio teste cria — continua com a do seed.
 */
export const SENHA_DO_SEED = "portal3e2026";

let mapa: Record<string, string> | null = null;

export function senhaDe(email: string): string {
  const arquivo = process.env.PORTAL3E_SENHAS?.trim();
  if (!arquivo) return SENHA_DO_SEED;
  mapa ??= JSON.parse(readFileSync(arquivo, "utf8")) as Record<string, string>;
  return mapa[email] ?? SENHA_DO_SEED;
}
