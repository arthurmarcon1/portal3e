import { z } from "zod";

/** Entradas das Server Actions de alimentação. Mensagens já em português. */

const id = (rotulo: string) => z.string().uuid(`${rotulo} inválido. Recarregue a página e tente de novo.`);

export const esquemaEnvio = z.object({
  contrato_id: id("Contrato"),
});

export const esquemaTranscricao = z.object({
  id: id("Alimentação"),
  transcricao: z
    .string()
    .trim()
    .min(3, "Escreva o que foi dito no áudio (ou o que a foto mostra).")
    .max(4000, "A transcrição passa de 4.000 caracteres. Resuma."),
});

const idOpcional = (rotulo: string) =>
  id(rotulo)
    .nullable()
    .optional()
    .or(z.literal("").transform(() => null))
    .transform((v) => v ?? null);

const FORMAS = ["pix", "ted", "cartao", "boleto", "dinheiro", "cheque", "bankline", "saque"] as const;

export const esquemaConferencia = z
  .object({
    id: id("Alimentação"),
    // 0043: movimento (entrada ou saída, pela rubrica) ou transferência entre contas.
    tipo: z.enum(["movimento", "transferencia"], { message: "Diga se é movimento ou transferência." }).default("movimento"),
    rubrica_id: idOpcional("Rubrica"),
    unidade_id: idOpcional("Cliente"),
    descricao: z.string().trim().min(3, "Escreva uma descrição.").max(500, "A descrição passa de 500 caracteres."),
    valor: z.coerce
      .number({ message: "Informe o valor em reais." })
      .positive("O valor precisa ser maior que zero.")
      .max(999_999_999, "Confira o valor: ele está alto demais."),
    competencia: z
      .string()
      .regex(/^\d{4}-\d{2}$/, "Informe o mês da competência.")
      .transform((v) => `${v}-01`),
    // 0037: o mesmo gasto (gasolina, alimentação) pode ser da propriedade ou da
    // empresa que foi atendê-la. Quem confere decide; o padrão é a propriedade.
    custo_de: z.enum(["propriedade", "empresa"], { message: "Diga de quem é o custo." }).default("propriedade"),
    responsavel: z
      .string()
      .trim()
      .max(120, "O nome de quem teve o custo passa de 120 caracteres.")
      .optional()
      .transform((v) => v || null),
    // Livro caixa (0039–0041), tudo opcional. O fornecedor vem pelo NOME
    // (autocompletar): a action acha o cadastro ou cria um novo do cliente.
    fornecedor: z
      .string()
      .trim()
      .max(200, "O nome do fornecedor passa de 200 caracteres.")
      .optional()
      .transform((v) => v || null),
    conta_bancaria_id: idOpcional("Conta"),
    conta_destino_id: idOpcional("Conta de destino"),
    forma_pagamento: z
      .enum(FORMAS, { message: "Escolha a forma de pagamento da lista." })
      .optional()
      .or(z.literal("").transform(() => undefined))
      .transform((v) => v ?? null),
    cheque_numero: z
      .string()
      .trim()
      .regex(/^\d{0,20}$/, "O número do cheque tem só dígitos.")
      .optional()
      .transform((v) => v || null),
  })
  .superRefine((v, ctx) => {
    if (v.tipo === "movimento" && !v.rubrica_id) {
      ctx.addIssue({ code: "custom", path: ["rubrica_id"], message: "Escolha a rubrica." });
    }
    if (v.tipo === "transferencia" && !v.conta_bancaria_id && !v.conta_destino_id) {
      ctx.addIssue({
        code: "custom",
        path: ["conta_bancaria_id"],
        message: "Diga de qual conta saiu ou para qual entrou o dinheiro.",
      });
    }
    if (v.tipo === "transferencia" && v.conta_bancaria_id && v.conta_bancaria_id === v.conta_destino_id) {
      ctx.addIssue({ code: "custom", path: ["conta_destino_id"], message: "A conta de destino é outra." });
    }
    if (v.cheque_numero && v.forma_pagamento !== "cheque") {
      ctx.addIssue({ code: "custom", path: ["cheque_numero"], message: "Número de cheque só com a forma cheque." });
    }
  });

export const esquemaRecusa = z.object({
  id: id("Alimentação"),
  motivo: z.string().trim().min(5, "Diga por que a alimentação foi recusada.").max(500),
});

export type EntradaConferencia = z.input<typeof esquemaConferencia>;

/**
 * Correção do lançamento conferido (0049): só a classificação. Valor, data e
 * descrição não vêm — não mudam.
 */
export const esquemaCorrecao = z.object({
  id: id("Lançamento"),
  rubrica_id: id("Rubrica"),
  fornecedor: z
    .string()
    .trim()
    .max(200, "O nome do fornecedor passa de 200 caracteres.")
    .optional()
    .transform((v) => v || null),
  conta_bancaria_id: idOpcional("Conta"),
});

export type EntradaCorrecao = z.input<typeof esquemaCorrecao>;

const competencia = z.string().regex(/^\d{4}-\d{2}-01$/, "Mês inválido. Recarregue a página e tente de novo.");

export const esquemaFechamento = z.object({
  contrato_id: id("Contrato"),
  competencia,
  extratos: z
    .array(
      z.object({
        conta_bancaria_id: id("Conta"),
        saldo: z.number({ message: "Informe o saldo do extrato em reais." }).finite().min(-999_999_999).max(999_999_999),
      }),
    )
    .max(50),
});

export const esquemaReabertura = z.object({
  contrato_id: id("Contrato"),
  competencia,
  motivo: z
    .string()
    .trim()
    .min(10, "Escreva o motivo da reabertura (pelo menos 10 caracteres).")
    .max(1000, "O motivo passa de 1.000 caracteres. Resuma."),
});

export function primeiraMensagem(erro: z.ZodError): string {
  return erro.issues[0]?.message ?? "Confira os campos e tente de novo.";
}
