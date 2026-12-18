import { z } from "zod";

import { CAMPOS, type Mapeamento } from "./mapeamento";

/** Entradas das Server Actions da importação (0052). Mensagens já em português. */

const id = (rotulo: string) => z.string().uuid(`${rotulo} inválido. Recarregue a página e tente de novo.`);

const chaveDeColuna = z.string().trim().min(1).max(200);

export const esquemaMapeamento = z.object({
  versao: z.literal(1),
  abasIgnoradas: z.array(z.string().max(200)).max(100),
  colunas: z.object(Object.fromEntries(CAMPOS.map((c) => [c, chaveDeColuna.optional()])) as Record<(typeof CAMPOS)[number], z.ZodOptional<typeof chaveDeColuna>>),
  valor: z.enum(["duas_colunas", "coluna_com_sinal"]),
  propriedade: z.enum(["sufixo", "coluna", "unica"]),
  unidades: z.record(z.string().max(200), z.string().uuid("Unidade inválida. Escolha de novo a propriedade.")),
}) satisfies z.ZodType<Mapeamento>;

export const esquemaArquivo = z.object({
  contrato: id("Contrato"),
  mapeamentoId: id("Mapeamento").optional(),
});

export const esquemaImportacao = z.object({
  contrato: id("Contrato"),
  mapeamento: z
    .string()
    .transform((t, ctx) => {
      try {
        return JSON.parse(t) as unknown;
      } catch {
        ctx.addIssue({ code: "custom", message: "O mapeamento não veio inteiro. Recarregue a página e tente de novo." });
        return z.NEVER;
      }
    })
    .pipe(esquemaMapeamento),
});

export const esquemaSalvarMapeamento = z.object({
  contratante: id("Cliente"),
  nome: z.string().trim().min(1, "Dê um nome ao mapeamento.").max(80, "Use um nome de até 80 caracteres."),
  mapeamento: esquemaMapeamento,
});

/** O limite de corpo da Server Action é 8 MB (next.config.ts). */
export const TAMANHO_MAXIMO = 8 * 1024 * 1024;

export function primeiraMensagem(erro: z.ZodError): string {
  return erro.issues[0]?.message ?? "Dados inválidos.";
}
