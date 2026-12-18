"use client";

import { Ban, CheckCircle2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { AvisoErro } from "@/components/aviso-erro";
import { Button } from "@/components/ui/button";
import { FORMAS_DE_PAGAMENTO } from "@/features/alimentacoes/forma-de-pagamento";
import { cancelarPrevisto, criarContaDoPlano, pagarPrevisto, registrarMovimento } from "@/features/movimento/actions";
import { cn } from "@/lib/utils";

type Opcao = { id: string; nome: string };
type Rubrica = Opcao & { natureza?: string };

const CAMPO =
  "h-11 w-full rounded-md border border-borda-campo bg-fundo px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-acao";

function Rotulo({ texto, children, className }: { texto: string; children: React.ReactNode; className?: string }) {
  // Rótulo que envolve o campo: associação implícita, sem id.
  return (
    <label className={cn("grid gap-1.5 text-sm", className)}>
      <span className="font-medium">{texto}</span>
      {children}
    </label>
  );
}

function hoje() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** Lançar o que aconteceu, ou prever o que vai acontecer (0053). */
export function FormularioMovimento({
  contrato,
  rubricas,
  unidades,
  fornecedores,
  contas,
}: {
  contrato: string;
  rubricas: Rubrica[];
  unidades: Opcao[];
  fornecedores: string[];
  contas: Opcao[];
}) {
  const router = useRouter();
  const lista = useId();
  const [tipo, setTipo] = useState<"previsto" | "realizado">("previsto");
  const [sentido, setSentido] = useState<"saida" | "entrada">("saida");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const doLado = rubricas.filter((r) => !r.natureza || r.natureza === (sentido === "entrada" ? "receita" : "despesa"));

  function enviar(form: FormData) {
    setErro(null);
    iniciar(async () => {
      const r = await registrarMovimento({ ...Object.fromEntries(form), contrato, tipo, sentido });
      if (!r.ok) return setErro(r.erro);
      toast.success(
        tipo === "realizado"
          ? "Lançamento registrado."
          : r.dados.quantos > 1
            ? `${r.dados.quantos} previstos criados, um por mês.`
            : "Previsto criado.",
      );
      (document.getElementById("form-movimento") as HTMLFormElement | null)?.reset();
      router.refresh();
    });
  }

  return (
    <form id="form-movimento" action={enviar} className="grid gap-4" noValidate>
      <AvisoErro mensagem={erro} />
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["previsto", "Previsto (data futura)"],
            ["realizado", "Já aconteceu"],
          ] as const
        ).map(([v, t]) => (
          <button
            key={v}
            type="button"
            onClick={() => setTipo(v)}
            aria-pressed={tipo === v}
            className={cn(
              "min-h-11 rounded-md border px-4 text-sm font-medium",
              tipo === v ? "border-acao bg-acao text-white" : "border-borda-campo bg-fundo hover:bg-fundo-hover",
            )}
          >
            {t}
          </button>
        ))}
        <span className="mx-1 w-px self-stretch bg-borda" aria-hidden />
        {(
          [
            ["saida", "Saída (pagar)"],
            ["entrada", "Entrada (receber)"],
          ] as const
        ).map(([v, t]) => (
          <button
            key={v}
            type="button"
            onClick={() => setSentido(v)}
            aria-pressed={sentido === v}
            className={cn(
              "min-h-11 rounded-md border px-4 text-sm font-medium",
              sentido === v
                ? v === "saida"
                  ? "border-erro bg-erro-suave text-erro"
                  : "border-info bg-info-suave text-info"
                : "border-borda-campo bg-fundo hover:bg-fundo-hover",
            )}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Rotulo texto={tipo === "previsto" ? "Vencimento" : "Data"}>
          <input name="data" type="date" required defaultValue={hoje()} className={CAMPO} />
        </Rotulo>
        <Rotulo texto="Valor (R$)">
          <input name="valor" type="number" step="0.01" min="0.01" required inputMode="decimal" className={CAMPO} />
        </Rotulo>
        <Rotulo texto="Descrição" className="sm:col-span-2">
          <input name="descricao" required maxLength={200} placeholder="Ex.: conta de luz, parcela do trator" className={CAMPO} />
        </Rotulo>
        <Rotulo texto={tipo === "previsto" ? "Conta do plano (pode escolher no pagamento)" : "Conta do plano"} className="sm:col-span-2">
          <select name="rubrica" defaultValue="" className={CAMPO}>
            <option value="">{tipo === "previsto" ? "Escolher depois" : "Escolha…"}</option>
            {doLado.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </select>
        </Rotulo>
        <Rotulo texto="Fornecedor ou cliente" className="sm:col-span-2">
          <input name="fornecedor" list={lista} autoComplete="off" maxLength={120} className={CAMPO} />
        </Rotulo>
        <datalist id={lista}>
          {fornecedores.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
        <Rotulo texto="Conta bancária">
          <select name="conta_bancaria" defaultValue="" className={CAMPO}>
            <option value="">—</option>
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </Rotulo>
        <Rotulo texto="Propriedade">
          <select name="unidade" defaultValue={unidades.length === 1 ? unidades[0].id : ""} className={CAMPO}>
            <option value="">—</option>
            {unidades.map((u) => (
              <option key={u.id} value={u.id}>
                {u.nome}
              </option>
            ))}
          </select>
        </Rotulo>
        <Rotulo texto="Forma de pagamento">
          <select name="forma" defaultValue="" className={CAMPO}>
            <option value="">—</option>
            {FORMAS_DE_PAGAMENTO.map((f) => (
              <option key={f.valor} value={f.valor}>
                {f.rotulo}
              </option>
            ))}
          </select>
        </Rotulo>
        {tipo === "previsto" ? (
          <Rotulo texto="Repetir todo mês (vezes)">
            <input name="vezes" type="number" min={1} max={36} defaultValue={1} className={CAMPO} />
          </Rotulo>
        ) : null}
      </div>
      <div>
        <Button type="submit" disabled={pendente} className="min-h-11">
          <Plus aria-hidden strokeWidth={1.75} />
          {pendente ? "Salvando…" : tipo === "previsto" ? "Criar previsto" : "Registrar lançamento"}
        </Button>
      </div>
    </form>
  );
}

/** Pagar (vira lançamento) ou cancelar um previsto, na própria linha. */
export function AcoesDoPrevisto({
  id,
  valor,
  temConta,
  rubricas,
  contas,
}: {
  id: string;
  valor: number;
  temConta: boolean;
  rubricas: Rubrica[];
  contas: Opcao[];
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState<"pagar" | "cancelar" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();

  function pagar(form: FormData) {
    setErro(null);
    iniciar(async () => {
      const r = await pagarPrevisto({ ...Object.fromEntries(form), previsto: id });
      if (!r.ok) return setErro(r.erro);
      toast.success("Pagamento registrado: virou lançamento.");
      setAberto(null);
      router.refresh();
    });
  }
  function cancelar(form: FormData) {
    setErro(null);
    iniciar(async () => {
      const r = await cancelarPrevisto({ ...Object.fromEntries(form), previsto: id });
      if (!r.ok) return setErro(r.erro);
      toast.success("Previsto cancelado.");
      setAberto(null);
      router.refresh();
    });
  }

  if (!aberto) {
    return (
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" className="min-h-9" onClick={() => setAberto("pagar")}>
          <CheckCircle2 aria-hidden strokeWidth={1.75} /> Pagar
        </Button>
        <Button type="button" size="sm" variant="outline" className="min-h-9" onClick={() => setAberto("cancelar")}>
          <Ban aria-hidden strokeWidth={1.75} /> Cancelar
        </Button>
      </div>
    );
  }

  return (
    <form action={aberto === "pagar" ? pagar : cancelar} className="grid gap-2 rounded-md border border-borda bg-fundo-alt p-3 text-left">
      <AvisoErro mensagem={erro} />
      {aberto === "pagar" ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Rotulo texto="Pago em">
            <input name="data" type="date" required defaultValue={hoje()} className={CAMPO} />
          </Rotulo>
          <Rotulo texto="Valor pago (R$)">
            <input name="valor" type="number" step="0.01" min="0.01" defaultValue={valor.toFixed(2)} className={CAMPO} />
          </Rotulo>
          {!temConta ? (
            <Rotulo texto="Conta do plano" className="sm:col-span-2">
              <select name="rubrica" defaultValue="" className={CAMPO}>
                <option value="">Escolha…</option>
                {rubricas.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nome}
                  </option>
                ))}
              </select>
            </Rotulo>
          ) : null}
          <Rotulo texto="Saiu/entrou pela conta" className="sm:col-span-2">
            <select name="conta_bancaria" defaultValue="" className={CAMPO}>
              <option value="">A do previsto</option>
              {contas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </Rotulo>
        </div>
      ) : (
        <Rotulo texto="Motivo do cancelamento">
          <input name="motivo" required minLength={3} maxLength={300} className={CAMPO} />
        </Rotulo>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pendente} variant={aberto === "cancelar" ? "destructive" : "default"} className="min-h-9">
          {pendente ? "Salvando…" : aberto === "pagar" ? "Confirmar pagamento" : "Cancelar previsto"}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="min-h-9" onClick={() => setAberto(null)}>
          Voltar
        </Button>
      </div>
    </form>
  );
}

/** Conta ou subconta nova no plano do cliente. */
export function FormularioNovaConta({ contrato, contas }: { contrato: string; contas: { id: string; nome: string; natureza: string }[] }) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  function enviar(form: FormData) {
    setErro(null);
    iniciar(async () => {
      const r = await criarContaDoPlano({ ...Object.fromEntries(form), contrato });
      if (!r.ok) return setErro(r.erro);
      toast.success("Conta criada no plano do cliente.");
      (document.getElementById("form-nova-conta") as HTMLFormElement | null)?.reset();
      router.refresh();
    });
  }
  return (
    <form id="form-nova-conta" action={enviar} className="grid gap-3" noValidate>
      <AvisoErro mensagem={erro} />
      <Rotulo texto="Nome">
        <input name="nome" required maxLength={80} placeholder="Ex.: Energia elétrica" className={CAMPO} />
      </Rotulo>
      <Rotulo texto="Dentro de (para subconta)">
        <select name="pai" defaultValue="" className={CAMPO}>
          <option value="">Nenhuma — é uma conta nova</option>
          {contas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome} ({c.natureza === "receita" ? "entrada" : "saída"})
            </option>
          ))}
        </select>
      </Rotulo>
      <Rotulo texto="Conta nova é de">
        <select name="natureza" defaultValue="despesa" className={CAMPO}>
          <option value="despesa">Saída (despesa)</option>
          <option value="receita">Entrada (receita)</option>
        </select>
      </Rotulo>
      <div>
        <Button type="submit" variant="outline" disabled={pendente} className="min-h-11">
          <Plus aria-hidden strokeWidth={1.75} /> {pendente ? "Criando…" : "Criar conta"}
        </Button>
      </div>
    </form>
  );
}
