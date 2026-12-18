"use client";

import { Ban, CheckCircle2, ExternalLink, Pencil, RotateCcw, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { CampoBusca } from "@/components/campo-busca";
import { MenuLinha } from "@/components/menu-linha";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cancelarPrevisto, desfazerPagamento, editarPrevisto, pagarPrevisto, reabrirPrevisto } from "@/features/movimento/actions";
import type { PrevistoDaEquipe } from "@/features/movimento/queries";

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

type Aberto = "pagar" | "editar" | "cancelar" | "desfazer" | null;

/** O que se faz com uma conta a pagar ou a receber, conforme a situação. */
export function AcoesDoPrevisto({ previsto: p }: { previsto: PrevistoDaEquipe }) {
  const [aberto, setAberto] = useState<Aberto>(null);
  const fechar = () => setAberto(null);
  const reabrir = useEnvio(reabrirPrevisto, { mensagem: "Voltou para em aberto." });
  const receber = p.sentido === "entrada";

  return (
    <div className="flex items-center justify-end gap-1">
      {p.status === "previsto" ? (
        <>
          <Button type="button" size="sm" variant="outline" className="min-h-9 text-acao" onClick={() => setAberto("pagar")}>
            <CheckCircle2 aria-hidden strokeWidth={1.75} /> {receber ? "Recebi" : "Paguei"}
          </Button>
          <MenuLinha>
            <DropdownMenuItem onSelect={() => setAberto("editar")}>
              <Pencil aria-hidden strokeWidth={1.5} /> Editar
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => setAberto("cancelar")}>
              <Ban aria-hidden strokeWidth={1.5} /> Cancelar conta
            </DropdownMenuItem>
          </MenuLinha>
        </>
      ) : p.status === "pago" ? (
        <MenuLinha>
          <DropdownMenuItem asChild>
            <Link href={`/admin/alimentacoes/lancamentos/${p.lancamento_id}`}>
              <ExternalLink aria-hidden strokeWidth={1.5} /> Abrir lançamento
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onSelect={() => setAberto("desfazer")}>
            <Undo2 aria-hidden strokeWidth={1.5} /> Desfazer {receber ? "recebimento" : "pagamento"}
          </DropdownMenuItem>
        </MenuLinha>
      ) : (
        <Button type="button" size="sm" variant="outline" className="min-h-9" disabled={reabrir.pendente} onClick={() => reabrir.executar({ previsto: p.id })}>
          <RotateCcw aria-hidden strokeWidth={1.75} /> Reabrir
        </Button>
      )}

      <DialogoFormulario
        aberto={aberto === "pagar"}
        aoFechar={fechar}
        titulo={receber ? "Registrar recebimento" : "Registrar pagamento"}
        descricao={`${p.descricao} · ${p.cliente}. Vira lançamento na data que você informar.`}
      >
        <Pagar p={p} aoFechar={fechar} />
      </DialogoFormulario>
      <DialogoFormulario aberto={aberto === "editar"} aoFechar={fechar} titulo="Editar conta" descricao={`${p.cliente} · ${receber ? "a receber" : "a pagar"}`}>
        <Editar p={p} aoFechar={fechar} />
      </DialogoFormulario>
      <DialogoFormulario aberto={aberto === "cancelar"} aoFechar={fechar} titulo="Cancelar conta" descricao={`${p.descricao}. Sai da lista em aberto; dá para reabrir depois.`}>
        <Cancelar p={p} aoFechar={fechar} />
      </DialogoFormulario>
      <DialogoFormulario
        aberto={aberto === "desfazer"}
        aoFechar={fechar}
        titulo={receber ? "Desfazer recebimento" : "Desfazer pagamento"}
        descricao={`O lançamento de ${p.descricao} sai dos números e a conta volta para em aberto.`}
      >
        <Desfazer p={p} aoFechar={fechar} />
      </DialogoFormulario>
    </div>
  );
}

type Props = { p: PrevistoDaEquipe; aoFechar: () => void };

function Pagar({ p, aoFechar }: Props) {
  const { opcoes, erro, carregando } = useOpcoes(p.contrato_id);
  const [rubrica, setRubrica] = useState(p.rubrica_id ?? "");
  const envio = useEnvio(pagarPrevisto, { mensagem: p.sentido === "entrada" ? "Recebimento registrado." : "Pagamento registrado.", depois: aoFechar });
  const natureza = p.sentido === "entrada" ? "receita" : "despesa";
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { previsto: p.id })}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Rotulo texto={p.sentido === "entrada" ? "Recebido em" : "Pago em"}>
          <input name="data" type="date" defaultValue={hojeIso()} className={CAMPO} />
        </Rotulo>
        <CampoValor rotulo={p.sentido === "entrada" ? "Valor recebido (R$)" : "Valor pago (R$)"} inicial={p.valor} />
      </div>
      {carregando ? (
        <Carregando />
      ) : opcoes ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {!p.rubrica_id ? (
            <CampoBusca rotulo="Conta do plano" name="rubrica" opcoes={opcoes.rubricas.filter((r) => r.natureza === natureza)} valor={rubrica} aoMudar={setRubrica} />
          ) : null}
          <SelecaoSimples rotulo={p.sentido === "entrada" ? "Entrou em qual conta" : "Saiu de qual conta"} name="conta_bancaria" opcoes={opcoes.contas} inicial={p.conta_bancaria_id} />
        </div>
      ) : null}
      <RodapeDoFormulario erro={envio.erro ?? erro ?? null} pendente={envio.pendente} bloqueado={!opcoes} rotulo={p.sentido === "entrada" ? "Confirmar recebimento" : "Confirmar pagamento"} aoFechar={aoFechar} />
    </form>
  );
}

const temSeguintes = (p: PrevistoDaEquipe) => p.parcela !== null && p.parcelas !== null && p.parcela < p.parcelas;

function Seguintes({ texto }: { texto: string }) {
  return (
    <label className="flex min-h-11 items-center gap-3 rounded-md border border-borda bg-fundo-alt px-3 text-sm">
      <input type="checkbox" name="seguintes" className="size-4 accent-[var(--acao)]" />
      {texto}
    </label>
  );
}

function Editar({ p, aoFechar }: Props) {
  const { opcoes, erro, carregando } = useOpcoes(p.contrato_id);
  const envio = useEnvio(editarPrevisto, {
    mensagem: (d) => (d && d.quantos > 1 ? `${d.quantos} contas atualizadas.` : "Conta atualizada."),
    depois: aoFechar,
  });
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { previsto: p.id })}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Rotulo texto="Vencimento">
          <input name="data" type="date" defaultValue={p.vencimento} className={CAMPO} />
        </Rotulo>
        <CampoValor inicial={p.valor} />
      </div>
      <Rotulo texto="Descrição">
        <input name="descricao" maxLength={200} defaultValue={p.descricao} autoComplete="off" className={CAMPO} />
      </Rotulo>
      {carregando ? <Carregando /> : opcoes ? <CamposDeClassificacao opcoes={opcoes} sentido={p.sentido} inicial={p} contaOpcional /> : null}
      {temSeguintes(p) ? <Seguintes texto="Mudar também as parcelas seguintes em aberto" /> : null}
      <RodapeDoFormulario erro={envio.erro ?? erro ?? null} pendente={envio.pendente} bloqueado={!opcoes} rotulo="Salvar" aoFechar={aoFechar} />
    </form>
  );
}

function Cancelar({ p, aoFechar }: Props) {
  const envio = useEnvio(cancelarPrevisto, { mensagem: "Conta cancelada.", depois: aoFechar });
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { previsto: p.id })}>
      <Rotulo texto="Motivo">
        <input name="motivo" maxLength={300} autoComplete="off" placeholder="Ex.: renegociado, lançado em dobro" className={CAMPO} />
      </Rotulo>
      {temSeguintes(p) ? <Seguintes texto="Cancelar também as parcelas seguintes em aberto" /> : null}
      <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Cancelar conta" destrutivo aoFechar={aoFechar} />
    </form>
  );
}

function Desfazer({ p, aoFechar }: Props) {
  const envio = useEnvio(desfazerPagamento, { mensagem: "Desfeito: a conta voltou para em aberto.", depois: aoFechar });
  return (
    <form onSubmit={(e) => envio.enviar(e, { previsto: p.id })}>
      <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Desfazer" destrutivo aoFechar={aoFechar} />
    </form>
  );
}
