"use client";

import { Pencil, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { CAMPO, CampoValor, DialogoFormulario, hojeIso, RodapeDoFormulario, Rotulo, useEnvio } from "@/components/movimento/base";
import { Button } from "@/components/ui/button";
import { rotuloDoMes } from "@/features/alimentacoes/resumo";
import { formatarReais } from "@/features/financeiro/painel";
import { criarContaDoPlano, editarContaDoPlano, salvarContaBancaria, salvarFornecedor, salvarSaldoDeAbertura } from "@/features/movimento/actions";
import type { ContaDoCliente, ContaDoPlano, FornecedorDoCliente } from "@/features/movimento/queries";
import { cn } from "@/lib/utils";

const semAcento = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// ---- Peças comuns ----

function Barra({ busca, aoBuscar, rotulo, children }: { busca?: string; aoBuscar?: (v: string) => void; rotulo?: string; children?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      {aoBuscar ? (
        <label className="relative min-w-0 flex-1 basis-56 sm:max-w-sm">
          <span className="sr-only">{rotulo}</span>
          <Search aria-hidden strokeWidth={1.5} className="pointer-events-none absolute top-3.5 left-3 size-4 text-texto-suave" />
          <input value={busca} onChange={(e) => aoBuscar(e.target.value)} placeholder={rotulo} className={cn(CAMPO, "pl-9")} />
        </label>
      ) : (
        <span />
      )}
      {children}
    </div>
  );
}

function Inativo() {
  return <span className="rounded-full border border-borda-superficie bg-fundo-alt px-2 py-0.5 text-xs text-texto-suave">Desativado</span>;
}

function BotaoEditar({ nome, aoClicar }: { nome: string; aoClicar: () => void }) {
  return (
    <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0" aria-label={`Editar ${nome}`} onClick={aoClicar}>
      <Pencil aria-hidden strokeWidth={1.5} />
    </Button>
  );
}

function Ativo({ valor, aoMudar }: { valor: boolean; aoMudar: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-3 rounded-md border border-borda bg-fundo-alt px-3 text-sm">
      <input type="checkbox" checked={valor} onChange={(e) => aoMudar(e.target.checked)} className="size-4 accent-[var(--acao)]" />
      Ativo — aparece para escolher nos lançamentos
    </label>
  );
}

function Vazio({ children }: { children: ReactNode }) {
  return <p className="superficie px-4 py-12 text-center text-sm text-texto-suave">{children}</p>;
}

// ---- Contas bancárias e saldos ----

export function ContasDoCliente({ contrato, contas, podeEditar }: { contrato: string; contas: ContaDoCliente[]; podeEditar: boolean }) {
  const [editando, setEditando] = useState<ContaDoCliente | "nova" | null>(null);
  const [saldoDe, setSaldoDe] = useState<ContaDoCliente | null>(null);
  return (
    <>
      <Barra>
        {podeEditar ? (
          <Button type="button" className="min-h-11" onClick={() => setEditando("nova")}>
            <Plus aria-hidden strokeWidth={1.75} /> Nova conta bancária
          </Button>
        ) : null}
      </Barra>
      {contas.length === 0 ? (
        <Vazio>Nenhuma conta ainda. Cadastre o banco e o caixa do cliente para saber de onde o dinheiro saiu.</Vazio>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {contas.map((c) => (
            <li key={c.id} className={cn("superficie p-4", !c.ativo && "bg-fundo-alt")}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-semibold">
                  <span className="truncate">{c.nome}</span> {c.ativo ? null : <Inativo />}
                </span>
                {podeEditar ? <BotaoEditar nome={c.nome} aoClicar={() => setEditando(c)} /> : null}
              </div>
              {c.saldos.length === 0 ? (
                <p className="mt-1 text-sm text-texto-suave">Sem saldo de abertura informado.</p>
              ) : (
                <dl className="mt-1 max-h-44 overflow-y-auto text-sm">
                  {c.saldos.map((s) => (
                    <div key={s.competencia} className="flex justify-between gap-3 border-t border-borda py-1.5">
                      <dt className="text-texto-suave">Abriu {rotuloDoMes(s.competencia)} com</dt>
                      <dd className={cn("tabular-nums", s.saldo < 0 && "text-erro")}>{formatarReais(s.saldo)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {podeEditar ? (
                <button type="button" onClick={() => setSaldoDe(c)} className="mt-2 inline-flex min-h-9 items-center text-sm font-medium text-acao hover:underline">
                  Informar saldo de um mês
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <DialogoFormulario
        aberto={editando !== null}
        aoFechar={() => setEditando(null)}
        titulo={editando === "nova" ? "Nova conta bancária" : "Editar conta bancária"}
        descricao="Banco, caixa ou aplicação do cliente."
      >
        <FormularioConta contrato={contrato} conta={editando === "nova" ? null : editando} aoFechar={() => setEditando(null)} />
      </DialogoFormulario>
      <DialogoFormulario
        aberto={saldoDe !== null}
        aoFechar={() => setSaldoDe(null)}
        titulo={`Saldo de abertura · ${saldoDe?.nome ?? ""}`}
        descricao="Quanto havia na conta no dia 1 do mês, pelo extrato. Informar de novo corrige o que estava."
      >
        {saldoDe ? <FormularioSaldo contrato={contrato} conta={saldoDe} aoFechar={() => setSaldoDe(null)} /> : null}
      </DialogoFormulario>
    </>
  );
}

function FormularioConta({ contrato, conta, aoFechar }: { contrato: string; conta: ContaDoCliente | null; aoFechar: () => void }) {
  const [ativo, setAtivo] = useState(conta?.ativo ?? true);
  const envio = useEnvio(salvarContaBancaria, { mensagem: "Conta salva.", depois: aoFechar });
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { contrato, id: conta?.id ?? "", ativo })}>
      <Rotulo texto="Nome">
        <input name="nome" maxLength={120} defaultValue={conta?.nome} autoComplete="off" placeholder="Ex.: Banco do Brasil, Caixa" className={CAMPO} />
      </Rotulo>
      {conta ? <Ativo valor={ativo} aoMudar={setAtivo} /> : null}
      <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Salvar" aoFechar={aoFechar} />
    </form>
  );
}

function FormularioSaldo({ contrato, conta, aoFechar }: { contrato: string; conta: ContaDoCliente; aoFechar: () => void }) {
  const envio = useEnvio(salvarSaldoDeAbertura, { mensagem: "Saldo salvo.", depois: aoFechar });
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { contrato, conta: conta.id })}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Rotulo texto="Mês" dica="Ano e mês, como 2026-12.">
          <input name="mes" type="month" defaultValue={hojeIso().slice(0, 7)} className={CAMPO} />
        </Rotulo>
        <CampoValor rotulo="Saldo no dia 1 (R$)" name="saldo" />
      </div>
      <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Salvar saldo" aoFechar={aoFechar} />
    </form>
  );
}

// ---- Plano de contas ----

export function PlanoDoCliente({ contrato, plano, podeEditar }: { contrato: string; plano: ContaDoPlano[]; podeEditar: boolean }) {
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<ContaDoPlano | null>(null);
  const [nova, setNova] = useState<{ pai: string } | null>(null);
  const termo = semAcento(busca.trim());
  const casa = (c: ContaDoPlano) => !termo || semAcento(c.nome).includes(termo);
  const pais = plano.filter((c) => c.pai_id === null);

  return (
    <>
      <Barra busca={busca} aoBuscar={setBusca} rotulo="Procurar no plano">
        {podeEditar ? (
          <Button type="button" className="min-h-11" onClick={() => setNova({ pai: "" })}>
            <Plus aria-hidden strokeWidth={1.75} /> Nova conta
          </Button>
        ) : null}
      </Barra>
      {plano.length === 0 ? (
        <Vazio>Este cliente ainda usa o plano geral da 3e. Criar uma conta aqui começa um plano só dele, no lugar do geral.</Vazio>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {(
            [
              ["despesa", "Saídas"],
              ["receita", "Entradas"],
            ] as const
          ).map(([natureza, titulo]) => {
            const doLado = pais
              .filter((p) => p.natureza === natureza)
              .map((pai) => ({ pai, filhas: plano.filter((c) => c.pai_id === pai.id) }))
              .filter(({ pai, filhas }) => casa(pai) || filhas.some(casa));
            return (
              <section key={natureza} aria-labelledby={`plano-${natureza}`}>
                <h2 id={`plano-${natureza}`} className="mb-2 flex items-center gap-2 text-sm font-semibold">
                  <span aria-hidden className={cn("size-2.5 rounded-sm", natureza === "receita" ? "bg-info" : "bg-erro")} /> {titulo}
                </h2>
                {doLado.length === 0 ? (
                  <p className="superficie px-4 py-6 text-center text-sm text-texto-suave">{termo ? "Nada com esse nome." : "Nenhuma conta."}</p>
                ) : (
                  <ul className="superficie divide-y divide-borda">
                    {doLado.map(({ pai, filhas }) => (
                      <li key={pai.id}>
                        <Linha conta={pai} forte podeEditar={podeEditar} aoEditar={() => setEditando(pai)}>
                          {podeEditar && pai.ativa ? (
                            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Nova subconta em ${pai.nome}`} onClick={() => setNova({ pai: pai.id })}>
                              <Plus aria-hidden strokeWidth={1.5} />
                            </Button>
                          ) : null}
                        </Linha>
                        {filhas
                          .filter((f) => casa(pai) || casa(f))
                          .map((f) => (
                            <Linha key={f.id} conta={f} podeEditar={podeEditar} aoEditar={() => setEditando(f)} />
                          ))}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      <DialogoFormulario aberto={nova !== null} aoFechar={() => setNova(null)} titulo="Nova conta do plano" descricao="Conta é o título; subconta é onde se lança. Conta sem subconta também recebe lançamento.">
        {nova ? <FormularioNovaConta contrato={contrato} pais={pais.filter((p) => p.ativa)} pai={nova.pai} aoFechar={() => setNova(null)} /> : null}
      </DialogoFormulario>
      <DialogoFormulario aberto={editando !== null} aoFechar={() => setEditando(null)} titulo="Editar conta do plano" descricao="O nome novo vale também para os lançamentos antigos.">
        {editando ? <FormularioRubrica conta={editando} aoFechar={() => setEditando(null)} /> : null}
      </DialogoFormulario>
    </>
  );
}

function Linha({ conta, forte, podeEditar, aoEditar, children }: { conta: ContaDoPlano; forte?: boolean; podeEditar: boolean; aoEditar: () => void; children?: ReactNode }) {
  return (
    <div className={cn("flex min-h-11 items-center justify-between gap-2 pr-1 pl-4 text-sm", !forte && "pl-9", !conta.ativa && "text-texto-suave")}>
      <span className="flex min-w-0 items-center gap-2 py-1">
        <span className={cn("min-w-0", forte && "font-medium")}>{conta.nome}</span> {conta.ativa ? null : <Inativo />}
      </span>
      {podeEditar ? (
        <span className="flex shrink-0">
          {children}
          <BotaoEditar nome={conta.nome} aoClicar={aoEditar} />
        </span>
      ) : null}
    </div>
  );
}

function FormularioNovaConta({ contrato, pais, pai: inicial, aoFechar }: { contrato: string; pais: ContaDoPlano[]; pai: string; aoFechar: () => void }) {
  const [pai, setPai] = useState(inicial);
  const envio = useEnvio(criarContaDoPlano, { mensagem: "Conta criada.", depois: aoFechar });
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { contrato })}>
      <Rotulo texto="Nome">
        <input name="nome" maxLength={80} autoComplete="off" placeholder="Ex.: Energia elétrica" className={CAMPO} />
      </Rotulo>
      <Rotulo texto="Dentro de">
        <select name="pai" value={pai} onChange={(e) => setPai(e.target.value)} className={CAMPO}>
          <option value="">Nenhuma: é uma conta nova</option>
          {pais.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome} ({p.natureza === "receita" ? "entrada" : "saída"})
            </option>
          ))}
        </select>
      </Rotulo>
      {pai ? null : (
        <Rotulo texto="Tipo">
          <select name="natureza" defaultValue="despesa" className={CAMPO}>
            <option value="despesa">Saída</option>
            <option value="receita">Entrada</option>
          </select>
        </Rotulo>
      )}
      <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Criar conta" aoFechar={aoFechar} />
    </form>
  );
}

function FormularioRubrica({ conta, aoFechar }: { conta: ContaDoPlano; aoFechar: () => void }) {
  const [ativa, setAtiva] = useState(conta.ativa);
  const envio = useEnvio(editarContaDoPlano, { mensagem: "Conta salva.", depois: aoFechar });
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { rubrica: conta.id, ativa })}>
      <Rotulo texto="Nome">
        <input name="nome" maxLength={80} defaultValue={conta.nome} autoComplete="off" className={CAMPO} />
      </Rotulo>
      <Ativo valor={ativa} aoMudar={setAtiva} />
      <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Salvar" aoFechar={aoFechar} />
    </form>
  );
}

// ---- Fornecedores ----

const MOSTRAR = 100;

export function FornecedoresDoCliente({ contrato, fornecedores, podeEditar }: { contrato: string; fornecedores: FornecedorDoCliente[]; podeEditar: boolean }) {
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<FornecedorDoCliente | "novo" | null>(null);
  const termo = semAcento(busca.trim());
  const achados = fornecedores.filter((f) => !termo || semAcento(`${f.nome} ${f.documento ?? ""}`).includes(termo));
  return (
    <>
      <Barra busca={busca} aoBuscar={setBusca} rotulo="Procurar por nome ou CNPJ">
        {podeEditar ? (
          <Button type="button" className="min-h-11" onClick={() => setEditando("novo")}>
            <Plus aria-hidden strokeWidth={1.75} /> Novo fornecedor
          </Button>
        ) : null}
      </Barra>
      {achados.length === 0 ? (
        <Vazio>{termo ? "Ninguém com esse nome." : "Nenhum fornecedor ainda. Eles entram sozinhos quando você lança com um nome novo."}</Vazio>
      ) : (
        <ul className="superficie divide-y divide-borda">
          {achados.slice(0, MOSTRAR).map((f) => (
            <li key={f.id} className={cn("flex items-center gap-3 py-1 pr-1 pl-4 text-sm", !f.ativo && "text-texto-suave")}>
              <span className="min-w-0 flex-1 py-1.5">
                <span className="flex items-center gap-2 font-medium">
                  <span className="truncate">{f.nome}</span> {f.ativo ? null : <Inativo />}
                </span>
                {f.documento ? <span className="block text-xs text-texto-suave tabular-nums">{formatarDocumento(f.documento)}</span> : null}
              </span>
              {f.lancamentos ? (
                <Link
                  href={`/admin/alimentacoes/lancamentos?contrato=${contrato}&busca=${encodeURIComponent(f.nome)}`}
                  className="inline-flex min-h-11 shrink-0 items-center text-xs text-acao hover:underline"
                >
                  {f.lancamentos} {f.lancamentos === 1 ? "lançamento" : "lançamentos"}
                </Link>
              ) : null}
              {podeEditar ? <BotaoEditar nome={f.nome} aoClicar={() => setEditando(f)} /> : null}
            </li>
          ))}
        </ul>
      )}
      {achados.length > MOSTRAR ? <p className="mt-2 text-xs text-texto-suave">Mostrando {MOSTRAR} de {achados.length}. Procure pelo nome para achar os outros.</p> : null}
      <DialogoFormulario aberto={editando !== null} aoFechar={() => setEditando(null)} titulo={editando === "novo" ? "Novo fornecedor" : "Editar fornecedor"} descricao="Quem vende para o cliente, ou compra dele.">
        <FormularioFornecedor contrato={contrato} fornecedor={editando === "novo" ? null : editando} aoFechar={() => setEditando(null)} />
      </DialogoFormulario>
    </>
  );
}

function FormularioFornecedor({ contrato, fornecedor: f, aoFechar }: { contrato: string; fornecedor: FornecedorDoCliente | null; aoFechar: () => void }) {
  const [ativo, setAtivo] = useState(f?.ativo ?? true);
  const envio = useEnvio(salvarFornecedor, { mensagem: "Fornecedor salvo.", depois: aoFechar });
  return (
    <form noValidate className="grid gap-4" onSubmit={(e) => envio.enviar(e, { contrato, id: f?.id ?? "", ativo })}>
      <Rotulo texto="Nome">
        <input name="nome" maxLength={120} defaultValue={f?.nome} autoComplete="off" className={CAMPO} />
      </Rotulo>
      <Rotulo texto="CNPJ ou CPF (opcional)">
        <input name="documento" inputMode="numeric" maxLength={20} defaultValue={f?.documento ? formatarDocumento(f.documento) : ""} autoComplete="off" className={CAMPO} />
      </Rotulo>
      {f ? <Ativo valor={ativo} aoMudar={setAtivo} /> : null}
      <RodapeDoFormulario erro={envio.erro} pendente={envio.pendente} rotulo="Salvar" aoFechar={aoFechar} />
    </form>
  );
}

function formatarDocumento(d: string): string {
  return d.length === 14
    ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    : d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
}
