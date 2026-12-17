"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, History } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

import { AvisoErro } from "@/components/aviso-erro";
import { CampoSelecao } from "@/components/campo-selecao";
import { CampoTexto } from "@/components/campo-texto";
import { Button } from "@/components/ui/button";
import { corrigirLancamento } from "@/features/alimentacoes/actions";
import { esquemaCorrecao } from "@/features/alimentacoes/schemas";
import { frequencia, sugestaoDoFornecedor, type HistoricoDoFornecedor } from "@/features/alimentacoes/sugestao";

type Opcao = { id: string; nome: string };

const SEM_CONTA = "sem-conta";

/** Rubrica, fornecedor e conta do lançamento — o que a correção pode mudar (0049). */
export function FormularioCorrecao({
  id,
  rubricaId,
  fornecedor,
  contaBancariaId,
  rubricas,
  fornecedores,
  contas,
  historico,
  voltar,
}: {
  id: string;
  rubricaId: string | null;
  fornecedor: string | null;
  contaBancariaId: string | null;
  rubricas: Opcao[];
  fornecedores: string[];
  contas: Opcao[];
  historico: HistoricoDoFornecedor[];
  voltar: string;
}) {
  const router = useRouter();
  const idLista = useId();
  const [erroGeral, setErroGeral] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    getValues,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof esquemaCorrecao>, unknown, z.output<typeof esquemaCorrecao>>({
    resolver: zodResolver(esquemaCorrecao),
    defaultValues: { id, rubrica_id: rubricaId ?? "", fornecedor: fornecedor ?? "", conta_bancaria_id: contaBancariaId ?? "" },
  });
  const digitado = useWatch({ control, name: "fornecedor" }) ?? "";
  const rubricaEscolhida = useWatch({ control, name: "rubrica_id" });
  const sugestao = sugestaoDoFornecedor(historico, digitado, rubricas);

  async function salvar() {
    setErroGeral(null);
    const r = await corrigirLancamento(getValues());
    if (!r.ok) return setErroGeral(r.erro);
    toast.success("Lançamento corrigido.");
    router.push(voltar);
  }

  return (
    <form onSubmit={handleSubmit(salvar)} className="grid gap-1" noValidate>
      <AvisoErro mensagem={erroGeral} />
      <Controller
        control={control}
        name="rubrica_id"
        render={({ field }) => (
          <CampoSelecao
            rotulo="Rubrica (conta › subconta)"
            opcoes={rubricas}
            valor={rubricas.some((r) => r.id === field.value) ? field.value : undefined}
            placeholder="Escolha a subconta…"
            aoMudar={field.onChange}
            erro={errors.rubrica_id?.message}
          />
        )}
      />
      <CampoTexto
        rotulo="Fornecedor ou cliente"
        dica="Comece a digitar: aparecem os já cadastrados. Nome novo vira cadastro deste cliente."
        list={idLista}
        autoComplete="off"
        erro={errors.fornecedor?.message}
        {...register("fornecedor")}
      />
      <datalist id={idLista}>
        {fornecedores.map((nome) => (
          <option key={nome} value={nome} />
        ))}
      </datalist>
      {sugestao ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-borda bg-fundo-alt px-3 py-2 text-sm">
          <span className="flex min-w-0 items-start gap-2">
            <History aria-hidden strokeWidth={1.5} className="mt-0.5 size-4 shrink-0 text-texto-suave" />
            <span>
              Costuma ir para <span className="font-medium">{sugestao.rubrica}</span>{" "}
              <span className="text-texto-suave">— {frequencia(sugestao)}.</span>
            </span>
          </span>
          {rubricaEscolhida === sugestao.rubrica_id ? (
            <span className="inline-flex items-center gap-1 text-texto-suave">
              <Check aria-hidden strokeWidth={1.5} className="size-4" /> Na rubrica acima
            </span>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              onClick={() => setValue("rubrica_id", sugestao.rubrica_id, { shouldDirty: true, shouldValidate: true })}
            >
              Usar esta rubrica
            </Button>
          )}
        </div>
      ) : null}
      <Controller
        control={control}
        name="conta_bancaria_id"
        render={({ field }) => (
          <CampoSelecao
            rotulo="Conta (banco ou caixa)"
            opcoes={[{ id: SEM_CONTA, nome: "Não informada" }, ...contas]}
            valor={field.value || SEM_CONTA}
            aoMudar={(v) => field.onChange(v === SEM_CONTA ? "" : v)}
            erro={errors.conta_bancaria_id?.message}
          />
        )}
      />
      <div className="mt-3">
        <Button type="submit" disabled={isSubmitting} className="min-h-11">
          {isSubmitting ? "Salvando…" : "Salvar correção"}
        </Button>
      </div>
    </form>
  );
}
