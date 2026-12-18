import { z } from "zod";

import { FORMAS_DE_PAGAMENTO } from "@/features/alimentacoes/forma-de-pagamento";

import { lerReais } from "./dinheiro";

/**
 * Lançar, prever, pagar, cancelar e criar conta pela tela (0053).
 * Os campos opcionais chegam como "" do formulário, ou nem chegam quando o
 * campo não é desenhado: os dois viram undefined.
 */
const uuid = z.string().uuid("Escolha uma opção da lista.");
const opcional = z
  .string()
  .trim()
  .default("")
  .transform((v) => (v === "" ? undefined : v));
const uuidOpcional = opcional.pipe(z.string().uuid().optional());
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
// Aceita o que se digita aqui: "1.234,56", "1234,56" ou "1234.56".
const valor = z
  .union([z.string(), z.number()], { message: "Informe o valor." })
  .transform((v) => (typeof v === "number" ? v : (lerReais(v) ?? Number.NaN)))
  .pipe(z.number({ message: "Informe o valor." }))
  .refine((v) => v > 0, "O valor tem de ser maior que zero.")
  .refine((v) => v <= 999_999_999, "Valor alto demais.");
/** Saldo de conta: pode ser zero ou negativo (cheque especial). */
const saldo = z
  .string()
  .transform((v) => lerReais(v) ?? Number.NaN)
  .pipe(z.number({ message: "Informe o saldo." }))
  .refine((v) => Math.abs(v) <= 999_999_999, "Valor alto demais.");
/** Caixa de marcar: o FormData manda "on" ou nada. */
const marcado = z
  .union([z.boolean(), z.literal("on")])
  .optional()
  .transform((v) => v === true || v === "on");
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
  seguintes: marcado,
});

export const esquemaSoContrato = uuid;
export const esquemaSoPrevisto = z.object({ previsto: uuid });

const descricao = z.string().trim().min(2, "Descreva o lançamento.").max(200);
const classificacao = {
  rubrica: uuidOpcional,
  fornecedor: opcional.pipe(z.string().max(120).optional()),
  conta_bancaria: uuidOpcional,
  unidade: uuidOpcional,
  forma: opcional.pipe(z.enum(formas).optional()),
};

export const esquemaEdicaoDePrevisto = z.object({ previsto: uuid, data, valor, descricao, ...classificacao, seguintes: marcado });

export const esquemaEdicaoDeLancamento = z.object({
  lancamento: uuid,
  // O conferido antigo só tem competência: sem data, fica como está.
  data: opcional.pipe(data.optional()),
  valor,
  descricao,
  ...classificacao,
  conta_destino: uuidOpcional,
  motivo: opcional.pipe(z.string().max(300).optional()),
});

export const esquemaExclusao = z.object({
  lancamento: uuid,
  motivo: z.string().trim().min(3, "Diga o motivo da exclusão.").max(300),
});

export const esquemaRestauracao = z.object({ excluido: uuid });

export const esquemaTransferencia = z
  .object({
    contrato: uuid,
    data,
    valor,
    origem: uuid,
    destino: uuid,
    descricao: opcional.pipe(z.string().max(200).optional()),
  })
  .refine((v) => v.origem !== v.destino, { message: "Escolha duas contas diferentes.", path: ["destino"] });

// ---- Cadastros do cliente ----
const nome = z.string().trim().min(2, "Dê um nome com pelo menos 2 letras.").max(120);

export const esquemaContaBancaria = z.object({ contrato: uuid, id: uuidOpcional, nome, ativo: z.boolean().default(true) });

export const esquemaSaldo = z.object({
  contrato: uuid,
  conta: uuid,
  mes: z.string().regex(/^\d{4}-\d{2}$/, "Informe o mês."),
  saldo,
});

export const esquemaFornecedor = z.object({
  contrato: uuid,
  id: uuidOpcional,
  nome,
  documento: z
    .string()
    .default("")
    .transform((v) => v.replace(/\D/g, ""))
    .refine((v) => v === "" || v.length === 11 || v.length === 14, "CPF tem 11 números e CNPJ tem 14.")
    .transform((v) => v || null),
  ativo: z.boolean().default(true),
});

export const esquemaEdicaoDeRubrica = z.object({
  rubrica: uuid,
  nome: z.string().trim().min(2, "Dê um nome à conta.").max(80),
  ativa: z.boolean(),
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
