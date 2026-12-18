import { z } from "zod";

import { FORMAS_DE_PAGAMENTO } from "@/features/alimentacoes/forma-de-pagamento";

/**
 * Lançar, prever, pagar, cancelar e criar conta pela tela (0053).
 * Os campos opcionais chegam como "" do formulário: viram undefined.
 */
const uuid = z.string().uuid("Escolha uma opção da lista.");
const opcional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? undefined : v));
const uuidOpcional = opcional.pipe(z.string().uuid().optional());
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const valor = z.coerce
  .number({ message: "Informe o valor." })
  .positive("O valor tem de ser maior que zero.")
  .max(999_999_999, "Valor alto demais.");
const formas = FORMAS_DE_PAGAMENTO.map((f) => f.valor) as [string, ...string[]];

export const esquemaMovimento = z
  .object({
    contrato: uuid,
    tipo: z.enum(["realizado", "previsto"]),
    sentido: z.enum(["entrada", "saida"], { message: "Diga se é entrada ou saída." }),
    data,
    valor,
    descricao: z.string().trim().min(2, "Descreva o lançamento.").max(200),
    rubrica: uuidOpcional,
    fornecedor: opcional.pipe(z.string().max(120).optional()),
    conta_bancaria: uuidOpcional,
    unidade: uuidOpcional,
    forma: opcional.pipe(z.enum(formas).optional()),
    vezes: z.coerce.number().int().min(1, "De 1 a 36 vezes.").max(36, "De 1 a 36 vezes.").default(1),
  })
  .refine((v) => v.tipo === "previsto" || v.rubrica, { message: "Escolha a conta do plano.", path: ["rubrica"] });

export const esquemaPagamento = z.object({
  previsto: uuid,
  data,
  valor: valor.optional(),
  rubrica: uuidOpcional,
  conta_bancaria: uuidOpcional,
});

export const esquemaCancelamento = z.object({
  previsto: uuid,
  motivo: z.string().trim().min(3, "Diga o motivo do cancelamento.").max(300),
});

export const esquemaNovaConta = z
  .object({
    contrato: uuid,
    nome: z.string().trim().min(2, "Dê um nome à conta.").max(80),
    natureza: opcional.pipe(z.enum(["receita", "despesa"]).optional()),
    pai: uuidOpcional,
  })
  .refine((v) => v.pai || v.natureza, { message: "Diga se a conta é de entrada ou de saída.", path: ["natureza"] });

export type EntradaMovimento = z.input<typeof esquemaMovimento>;
