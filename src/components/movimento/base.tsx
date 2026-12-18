"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { AvisoErro } from "@/components/aviso-erro";
import { CampoBusca } from "@/components/campo-busca";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FORMAS_DE_PAGAMENTO } from "@/features/alimentacoes/forma-de-pagamento";
import { frequencia, sugestaoDoFornecedor } from "@/features/alimentacoes/sugestao";
import { opcoesDoContrato } from "@/features/movimento/actions";
import { escreverReais, lerReais } from "@/features/movimento/dinheiro";
import type { OpcoesDoContrato } from "@/features/movimento/queries";
import type { Resultado } from "@/lib/erros";
import { cn } from "@/lib/utils";

/** Peças dos formulários do Conecta: campos, diálogo e envio. */

export const CAMPO =
  "h-11 w-full rounded-md border border-borda-campo bg-fundo px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-acao disabled:bg-fundo-alt disabled:text-texto-suave";

export function Rotulo({ texto, dica, children, className }: { texto: string; dica?: string; children: ReactNode; className?: string }) {
  // Rótulo que envolve o campo: associação implícita, sem id.
  return (
    <label className={cn("grid content-start gap-1.5 text-sm", className)}>
      <span className="font-medium">{texto}</span>
      {children}
      {dica ? <span className="text-xs text-texto-suave">{dica}</span> : null}
    </label>
  );
}

export function hojeIso() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** Valor em reais: aceita vírgula e arruma ao sair do campo. */
export function CampoValor({ rotulo = "Valor (R$)", name = "valor", inicial }: { rotulo?: string; name?: string; inicial?: number }) {
  return (
    <Rotulo texto={rotulo}>
      <input
        name={name}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        defaultValue={inicial === undefined ? "" : escreverReais(inicial)}
        onBlur={(e) => {
          const v = lerReais(e.currentTarget.value);
          if (v !== null) e.currentTarget.value = escreverReais(v);
        }}
        className={cn(CAMPO, "text-right tabular-nums")}
      />
    </Rotulo>
  );
}

/**
 * Envio por `onSubmit`, não por `action` do form: o React limpa os campos
 * quando a action termina, e quem errou um campo perdia tudo o que digitou.
 */
export function useEnvio<T>(
  acao: (entrada: Record<string, unknown>) => Promise<Resultado<T>>,
  {
    mensagem,
    depois,
    irPara,
  }: {
    mensagem: string | ((dados: T | undefined) => string);
    depois?: () => void;
    /** Tela para onde ir. No lugar do refresh: os dois juntos disputam, e a tela do excluído vira 404. */
    irPara?: string;
  },
) {
  const router = useRouter();
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  function enviar(evento: FormEvent<HTMLFormElement>, extra: Record<string, unknown> = {}) {
    evento.preventDefault();
    const entrada = { ...Object.fromEntries(new FormData(evento.currentTarget)), ...extra };
    executar(entrada);
  }
  function executar(entrada: Record<string, unknown>) {
    setErro(null);
    iniciar(async () => {
      const r = await acao(entrada);
      if (!r.ok) return setErro(r.erro);
      toast.success(typeof mensagem === "string" ? mensagem : mensagem(r.dados as T | undefined));
      depois?.();
      if (irPara) router.push(irPara);
      else router.refresh();
    });
  }
  return { erro, pendente, enviar, executar };
}

/** Diálogo de formulário: largo no computador, tela quase inteira no celular, com rolagem própria. */
export function DialogoFormulario({
  aberto,
  aoFechar,
  titulo,
  descricao,
  children,
}: {
  aberto: boolean;
  aoFechar: () => void;
  titulo: string;
  descricao: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && aoFechar()}>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:max-w-2xl"
        // Esc com a lista de opções aberta fecha a lista, não o formulário.
        onEscapeKeyDown={(e) => {
          if (document.activeElement?.getAttribute("aria-expanded") === "true") e.preventDefault();
        }}
      >
        <DialogHeader>
          <DialogTitle>{titulo}</DialogTitle>
          <DialogDescription>{descricao}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

export function RodapeDoFormulario({
  erro,
  pendente,
  rotulo,
  destrutivo,
  bloqueado,
  aoFechar,
}: {
  erro: string | null;
  pendente: boolean;
  /** Ainda falta algo para poder salvar (as opções do cliente, por exemplo). */
  bloqueado?: boolean;
  rotulo: string;
  destrutivo?: boolean;
  aoFechar?: () => void;
}) {
  return (
    <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 grid gap-3 rounded-b-xl border-t border-borda bg-fundo px-5 py-3">
      <AvisoErro mensagem={erro} />
      <div className="flex flex-wrap justify-end gap-2">
        {aoFechar ? (
          <Button type="button" variant="ghost" className="min-h-11" onClick={aoFechar}>
            Voltar
          </Button>
        ) : null}
        <Button type="submit" disabled={pendente || bloqueado} variant={destrutivo ? "destructive" : "default"} className="min-h-11 px-5">
          {pendente ? "Salvando…" : rotulo}
        </Button>
      </div>
    </div>
  );
}

/** As opções do contrato, buscadas quando o formulário abre. */
export function useOpcoes(contrato: string | undefined) {
  const [estado, setEstado] = useState<{ contrato: string; opcoes?: OpcoesDoContrato; erro?: string } | null>(null);
  useEffect(() => {
    if (!contrato) return;
    let vale = true;
    opcoesDoContrato(contrato).then(
      (r) => vale && setEstado(r.ok ? { contrato, opcoes: r.dados } : { contrato, erro: r.erro }),
      () => vale && setEstado({ contrato, erro: "Não foi possível carregar as opções. Feche e tente de novo." }),
    );
    return () => {
      vale = false;
    };
  }, [contrato]);
  const atual = estado?.contrato === contrato ? estado : null;
  return { opcoes: atual?.opcoes, erro: atual?.erro, carregando: Boolean(contrato) && !atual };
}

export function Carregando() {
  return (
    <div aria-live="polite" className="grid gap-3">
      <span className="sr-only">Carregando as opções do cliente…</span>
      {[0, 1, 2].map((i) => (
        <span key={i} aria-hidden className="h-11 animate-pulse rounded-md bg-fundo-hover" />
      ))}
    </div>
  );
}

export type Classificacao = {
  rubrica_id?: string | null;
  rubrica?: string | null;
  fornecedor?: string | null;
  conta_bancaria_id?: string | null;
  unidade_id?: string | null;
  forma?: string | null;
};

/**
 * Fornecedor, conta do plano, conta bancária, propriedade e forma. Escolheu um
 * fornecedor conhecido e a conta do plano está vazia: entra a de costume
 * (0048), com a frase dizendo de onde veio.
 */
export function CamposDeClassificacao({
  opcoes,
  sentido,
  inicial = {},
  contaOpcional = false,
}: {
  opcoes: OpcoesDoContrato;
  sentido: "entrada" | "saida" | null;
  inicial?: Classificacao;
  contaOpcional?: boolean;
}) {
  const natureza = sentido === "entrada" ? "receita" : "despesa";
  const plano = opcoes.rubricas.filter((r) => !sentido || !r.natureza || r.natureza === natureza);
  // A conta atual pode ter sido desativada: continua na lista, para não sumir ao editar.
  const doLado =
    inicial.rubrica_id && !opcoes.rubricas.some((r) => r.id === inicial.rubrica_id)
      ? [{ id: inicial.rubrica_id, nome: `${inicial.rubrica ?? "Conta atual"} (desativada)` }, ...plano]
      : plano;
  const [rubrica, setRubrica] = useState(inicial.rubrica_id ?? "");
  const [fornecedor, setFornecedor] = useState(inicial.fornecedor ?? "");
  const sugestao = sugestaoDoFornecedor(opcoes.historico, fornecedor, plano);
  const valida = doLado.some((r) => r.id === rubrica) ? rubrica : "";

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="grid content-start gap-1.5 text-sm">
        <Rotulo texto={sentido === "entrada" ? "Cliente ou comprador" : "Fornecedor"} dica="Nome novo entra no cadastro.">
          <input
            name="fornecedor"
            list="fornecedores-do-cliente"
            autoComplete="off"
            maxLength={120}
            value={fornecedor}
            onChange={(e) => {
              setFornecedor(e.target.value);
              const s = sugestaoDoFornecedor(opcoes.historico, e.target.value, plano);
              if (s && !valida) setRubrica(s.rubrica_id);
            }}
            className={CAMPO}
          />
        </Rotulo>
        <datalist id="fornecedores-do-cliente">
          {opcoes.fornecedores.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </div>
      <CampoBusca
        rotulo="Conta do plano"
        name="rubrica"
        opcoes={doLado}
        valor={valida}
        aoMudar={setRubrica}
        vazio={contaOpcional ? "Escolher no pagamento" : undefined}
        dica={
          sugestao && sugestao.rubrica_id !== valida ? (
            <button type="button" onClick={() => setRubrica(sugestao.rubrica_id)} className="text-left text-xs text-acao hover:underline">
              Usar {sugestao.rubrica} — {frequencia(sugestao)}
            </button>
          ) : sugestao ? (
            <span className="text-xs text-texto-suave">A de costume: {frequencia(sugestao)}.</span>
          ) : null
        }
      />
      <SelecaoSimples rotulo={sentido === "entrada" ? "Entra em qual conta" : "Sai de qual conta"} name="conta_bancaria" opcoes={opcoes.contas} inicial={inicial.conta_bancaria_id} />
      <SelecaoSimples
        rotulo="Propriedade"
        name="unidade"
        opcoes={opcoes.unidades}
        inicial={inicial.unidade_id ?? (opcoes.unidades.length === 1 ? opcoes.unidades[0].id : null)}
      />
      <SelecaoSimples
        rotulo="Forma de pagamento"
        name="forma"
        opcoes={FORMAS_DE_PAGAMENTO.map((f) => ({ id: f.valor, nome: f.rotulo }))}
        inicial={inicial.forma}
      />
    </div>
  );
}

export function SelecaoSimples({
  rotulo,
  name,
  opcoes,
  inicial,
  vazio = "Não informada",
}: {
  rotulo: string;
  name: string;
  opcoes: readonly { id: string; nome: string }[];
  inicial?: string | null;
  vazio?: string;
}) {
  return (
    <Rotulo texto={rotulo}>
      <select name={name} defaultValue={inicial ?? ""} className={CAMPO}>
        <option value="">{vazio}</option>
        {inicial && !opcoes.some((o) => o.id === inicial) ? <option value={inicial}>A atual (desativada)</option> : null}
        {opcoes.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nome}
          </option>
        ))}
      </select>
    </Rotulo>
  );
}
