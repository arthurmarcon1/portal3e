import { readFile } from "node:fs/promises";
import path from "node:path";

import { getUsuario, temPermissao } from "@/lib/auth/sessao";

/**
 * Modelo em branco do livro caixa (0052): as instruções, o plano de contas de
 * exemplo e a aba MODELO. É o arquivo que o Arthur desenhou, servido como está.
 *
 * Route handler **valida sozinho** (CLAUDE.md, invariante 9): sem sessão ou
 * sem `importacao:criar`, não sai arquivo. Sem auditoria de propósito, como o
 * modelo de pessoas: não há dado de ninguém nele.
 */

const ARQUIVO = path.join(process.cwd(), "src/features/importacao-livro-caixa/modelo/Modelo_Livro_Caixa_Portal3e.xlsx");

export async function GET() {
  const usuario = await getUsuario();
  if (!usuario) return new Response("Não autenticado.", { status: 401 });
  if (usuario.tipo !== "interno" || !(await temPermissao("importacao", "criar"))) {
    return new Response("Sem permissão.", { status: 403 });
  }

  const conteudo = await readFile(ARQUIVO);
  return new Response(new Uint8Array(conteudo), {
    headers: {
      "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "content-disposition": 'attachment; filename="Modelo_Livro_Caixa_Portal3e.xlsx"',
      "cache-control": "no-store",
    },
  });
}
