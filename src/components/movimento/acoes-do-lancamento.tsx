"use client";

import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { editarLancamento, excluirLancamento, restaurarLancamento } from "@/features/movimento/actions";
import type { LancamentoCompleto, OpcoesDoContrato } from "@/features/movimento/queries";

import { CAMPO, CamposDeClassificacao, CampoValor, DialogoFormulario, RodapeDoFormulario, Rotulo, SelecaoSimples, useEnvio } from "./base";

/** O lançamento inteiro, menos o lado e o cliente (0054). */
export function FormularioDoLancamento({ lancamento: l, opcoes, voltar }: { lancamento: LancamentoCompleto; opcoes: OpcoesDoContrato; voltar: string }) {
  const envio = useEnvio(editarLancamento, { mensagem: "Lançamento salvo.", irPara: voltar });
  const deFora = l.origem !== "manual";
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { lancamento: l.id })}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Rotulo texto="Data" dica={l.data ? undefined : "Este só tem o mês. Deixe em branco para manter."}>
          <input name="data" type="date" defaultValue={l.data ?? ""} className={CAMPO} />
        </Rotulo>
        <CampoValor inicial={l.valor} />
      </div>
      <Rotulo texto="Descrição">
        <input name="descricao" maxLength={200} defaultValue={l.descricao} autoComplete="off" className={CAMPO} />
      </Rotulo>
      {l.tipo === "transferencia" ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelecaoSimples rotulo="Saiu de" name="conta_bancaria" opcoes={opcoes.contas} inicial={l.conta_bancaria_id} vazio="Escolha…" />
            <SelecaoSimples rotulo="Foi para" name="conta_destino" opcoes={opcoes.contas} inicial={l.conta_destino_id} vazio="Escolha…" />
          </div>
          {/* A transferência não tem estes campos; vão como estão, para a edição não mexer neles. */}
          <input type="hidden" name="rubrica" value="" />
          <input type="hidden" name="fornecedor" value="" />
          <input type="hidden" name="unidade" value={l.unidade_id ?? ""} />
          <input type="hidden" name="forma" value={l.forma ?? ""} />
        </>
      ) : (
        <CamposDeClassificacao opcoes={opcoes} sentido={l.sentido} inicial={l} />
      )}
      {deFora ? (
        <Rotulo texto="Motivo" dica="Só é preciso se mudar valor, data ou descrição: este lançamento veio do produtor ou da planilha.">
          <input name="motivo" maxLength={300} autoComplete="off" placeholder="Ex.: nota fiscal com outro valor" className={CAMPO} />
        </Rotulo>
      ) : null}
      <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Salvar" />
    </form>
  );
}

export function BotaoExcluir({ lancamento: l, voltar }: { lancamento: LancamentoCompleto; voltar: string }) {
  const [aberto, setAberto] = useState(false);
  const envio = useEnvio(excluirLancamento, {
    mensagem: "Lançamento excluído. Ele fica em Excluídos, se precisar voltar.",
    irPara: voltar,
  });
  return (
    <>
      <Button type="button" variant="outline" className="min-h-11 text-erro" onClick={() => setAberto(true)}>
        <Trash2 aria-hidden strokeWidth={1.5} /> Excluir
      </Button>
      <DialogoFormulario
        aberto={aberto}
        aoFechar={() => setAberto(false)}
        titulo="Excluir lançamento"
        descricao={`${l.descricao} sai de todos os números. Dá para restaurar depois, em Excluídos.`}
      >
        <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { lancamento: l.id })}>
          <Rotulo texto="Motivo">
            <input name="motivo" maxLength={300} autoComplete="off" placeholder="Ex.: lançado em dobro" className={CAMPO} />
          </Rotulo>
          <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Excluir lançamento" destrutivo aoFechar={() => setAberto(false)} />
        </form>
      </DialogoFormulario>
    </>
  );
}

export function BotaoRestaurar({ excluido }: { excluido: string }) {
  const envio = useEnvio(
    async (entrada) => {
      const r = await restaurarLancamento(entrada);
      // Botão de linha, sem lugar para o erro: vai no aviso.
      if (!r.ok) toast.error(r.erro);
      return r;
    },
    { mensagem: "Lançamento restaurado." },
  );
  return (
    <Button type="button" size="sm" variant="outline" className="min-h-9" disabled={envio.pendente} onClick={() => envio.executar({ excluido })}>
      <RotateCcw aria-hidden strokeWidth={1.75} /> {envio.pendente ? "Restaurando…" : "Restaurar"}
    </Button>
  );
}
