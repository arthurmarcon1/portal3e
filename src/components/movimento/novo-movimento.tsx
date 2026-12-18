"use client";

import { ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, Check, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { registrarMovimento, transferirEntreContas } from "@/features/movimento/actions";
import type { ContratoDoConecta } from "@/features/movimento/queries";
import { cn } from "@/lib/utils";

import {
  CAMPO,
  CamposDeClassificacao,
  CampoValor,
  Carregando,
  DialogoFormulario,
  hojeIso,
  RodapeDoFormulario,
  Rotulo,
  SelecaoSimples,
  useEnvio,
  useOpcoes,
} from "./base";

type Lado = "saida" | "entrada" | "transferencia";

const LADOS = [
  { valor: "saida", texto: "Saída", icone: ArrowUpCircle, ativo: "border-erro bg-erro-suave text-erro" },
  { valor: "entrada", texto: "Entrada", icone: ArrowDownCircle, ativo: "border-info bg-info-suave text-info" },
  { valor: "transferencia", texto: "Transferência", icone: ArrowLeftRight, ativo: "border-texto bg-fundo-hover text-texto" },
] as const;

/**
 * Um botão para tudo que se lança: conta a pagar ou a receber (com repetição
 * mensal), o que já aconteceu e a transferência entre contas do cliente.
 */
export function NovoMovimento({
  contratos,
  contrato,
  inicio = "previsto",
}: {
  contratos: ContratoDoConecta[];
  /** Cliente já escolhido na tela; sem ele, o formulário pergunta. */
  contrato?: string;
  inicio?: "previsto" | "realizado";
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button type="button" className="min-h-11 px-4" onClick={() => setAberto(true)}>
        <Plus aria-hidden strokeWidth={1.75} />
        {inicio === "previsto" ? "Nova conta" : "Novo lançamento"}
      </Button>
      <DialogoFormulario
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo={inicio === "previsto" ? "Nova conta a pagar ou a receber" : "Novo lançamento"}
        descricao="O que ainda vai acontecer fica em aberto até ser pago. O que já aconteceu entra direto nos números."
      >
        <Formulario contratos={contratos} contratoInicial={contrato} inicio={inicio} aoFechar={() => setAberto(false)} />
      </DialogoFormulario>
    </>
  );
}

function Formulario({
  contratos,
  contratoInicial,
  inicio,
  aoFechar,
}: {
  contratos: ContratoDoConecta[];
  contratoInicial?: string;
  inicio: "previsto" | "realizado";
  aoFechar: () => void;
}) {
  const emUso = contratos.filter((c) => c.emUso);
  const outros = contratos.filter((c) => !c.emUso);
  const [contrato, setContrato] = useState(contratoInicial ?? (contratos.length === 1 ? contratos[0].id : ""));
  const [lado, setLado] = useState<Lado>("saida");
  const [previsto, setPrevisto] = useState(inicio === "previsto");
  const { opcoes, erro: erroDasOpcoes, carregando } = useOpcoes(contrato || undefined);
  const transferencia = lado === "transferencia";

  const movimento = useEnvio(registrarMovimento, {
    mensagem: (d) => (!previsto ? "Lançamento registrado." : d && d.quantos > 1 ? `${d.quantos} contas criadas, uma por mês.` : "Conta criada."),
    depois: aoFechar,
  });
  const transferir = useEnvio(transferirEntreContas, { mensagem: "Transferência registrada.", depois: aoFechar });
  const envio = transferencia ? transferir : movimento;

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => envio.enviar(e, transferencia ? { contrato } : { contrato, sentido: lado, tipo: previsto ? "previsto" : "realizado" })}
    >
      {contratos.length > 1 ? (
        <Rotulo texto="Cliente">
          <select value={contrato} onChange={(e) => setContrato(e.target.value)} className={CAMPO}>
            <option value="" disabled>
              Escolha o cliente…
            </option>
            <optgroup label="Com movimento">
              {emUso.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.cliente} · {c.numero}
                </option>
              ))}
            </optgroup>
            {outros.length ? (
              <optgroup label="Ainda sem movimento">
                {outros.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.cliente} · {c.numero}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
        </Rotulo>
      ) : null}

      <div role="group" aria-label="Tipo" className="grid grid-cols-3 gap-2">
        {LADOS.map(({ valor, texto, icone: Icone, ativo }) => (
          <button
            key={valor}
            type="button"
            aria-pressed={lado === valor}
            onClick={() => setLado(valor)}
            className={cn(
              "flex min-h-11 flex-wrap items-center justify-center gap-x-2 rounded-md border px-2 py-1.5 text-sm font-medium",
              lado === valor ? ativo : "border-borda-campo bg-fundo hover:bg-fundo-hover",
            )}
          >
            <Icone aria-hidden strokeWidth={1.75} className="size-4" />
            {texto}
          </button>
        ))}
      </div>

      {!transferencia ? (
        <div role="group" aria-label="Quando" className="grid grid-cols-2 gap-1 rounded-md border border-borda-superficie bg-fundo-alt p-1 text-sm">
          {(
            [
              [true, "Ainda vai acontecer"],
              [false, "Já aconteceu"],
            ] as const
          ).map(([v, texto]) => (
            <button
              key={texto}
              type="button"
              aria-pressed={previsto === v}
              onClick={() => setPrevisto(v)}
              className={cn(
                "flex min-h-9 items-center justify-center gap-1.5 rounded px-2",
                previsto === v ? "bg-fundo font-medium shadow-card" : "text-texto-suave hover:text-texto",
              )}
            >
              {previsto === v ? <Check aria-hidden strokeWidth={1.75} className="size-4 text-acao" /> : null}
              {texto}
            </button>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Rotulo texto={!transferencia && previsto ? "Vencimento" : "Data"}>
          <input name="data" type="date" defaultValue={hojeIso()} className={CAMPO} />
        </Rotulo>
        <CampoValor />
      </div>
      <Rotulo texto={transferencia ? "Descrição (opcional)" : "Descrição"}>
        <input
          name="descricao"
          maxLength={200}
          autoComplete="off"
          placeholder={transferencia ? "Ex.: aplicação, resgate, saque para o caixa" : lado === "entrada" ? "Ex.: venda de soja" : "Ex.: conta de luz, parcela do trator"}
          className={CAMPO}
        />
      </Rotulo>

      {!contrato ? (
        <p className="rounded-md bg-fundo-alt px-3 py-3 text-sm text-texto-suave">Escolha o cliente para ver o plano de contas dele.</p>
      ) : carregando ? (
        <Carregando />
      ) : opcoes ? (
        transferencia ? (
          opcoes.contas.length < 2 ? (
            <p className="rounded-md bg-alerta-suave px-3 py-3 text-sm">
              Este cliente tem menos de duas contas cadastradas.{" "}
              <Link href={`/admin/alimentacoes/cadastros?contrato=${contrato}`} className="font-medium text-acao underline">
                Cadastrar contas
              </Link>
            </p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <SelecaoSimples key={`de-${contrato}`} rotulo="Saiu de" name="origem" opcoes={opcoes.contas} vazio="Escolha…" />
              <SelecaoSimples key={`para-${contrato}`} rotulo="Foi para" name="destino" opcoes={opcoes.contas} vazio="Escolha…" />
            </div>
          )
        ) : (
          <>
            <CamposDeClassificacao key={contrato} opcoes={opcoes} sentido={lado} contaOpcional={previsto} />
            {previsto ? (
              <Rotulo texto="Repetir todo mês" dica="Para conta fixa ou parcelas. Cada mês vira uma conta, e dá para editar todas juntas depois.">
                <select name="vezes" defaultValue="1" className={CAMPO}>
                  <option value="1">Não repetir</option>
                  {Array.from({ length: 35 }, (_, i) => i + 2).map((n) => (
                    <option key={n} value={n}>
                      {n} vezes
                    </option>
                  ))}
                </select>
              </Rotulo>
            ) : null}
          </>
        )
      ) : null}

      <RodapeDoFormulario
        erro={envio.erro ?? erroDasOpcoes ?? null}
        pendente={envio.pendente}
        bloqueado={!opcoes}
        rotulo={transferencia ? "Registrar transferência" : previsto ? (lado === "saida" ? "Criar conta a pagar" : "Criar conta a receber") : "Registrar lançamento"}
        aoFechar={aoFechar}
      />
    </form>
  );
}
