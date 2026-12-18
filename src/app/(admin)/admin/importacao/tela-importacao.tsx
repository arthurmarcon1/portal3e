"use client";

import Link from "next/link";
import { AlertTriangle, Check, Download, FileSpreadsheet } from "lucide-react";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  gravarImportacao,
  lerArquivoDeLancamentos,
  preVisualizarImportacao,
  salvarMapeamento,
  type LeituraDoArquivo,
  type PreVisualizacao,
  type RelatorioFinal,
} from "@/features/importacao-livro-caixa/actions";
import {
  adivinharUnidade,
  ROTULOS_DA_SITUACAO,
  ROTULOS_DOS_CAMPOS,
  relatorioEmCsv,
  type Campo,
  type CelulaBruta,
  type LinhaDoRelatorio,
  type Mapeamento,
} from "@/features/importacao-livro-caixa/mapeamento";
import type { ClienteParaImportar, MapeamentoSalvo } from "@/features/importacao-livro-caixa/queries";
import { comparavel } from "@/features/importacao-livro-caixa/livro-caixa";
import { cn } from "@/lib/utils";

const CLASSE_SELECT =
  "h-11 w-full rounded-md border border-borda-campo bg-fundo px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-acao disabled:opacity-60";
const CLASSE_INPUT = CLASSE_SELECT;
const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBr = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");

/** Campos na ordem da tela; entrada/saída e valor aparecem conforme o formato. */
const CAMPOS_FIXOS: Campo[] = ["data", "fornecedor", "descricao", "conta", "subconta", "banco", "forma"];

/**
 * Importação em passos (pedido de 2026-12-18): cliente e contrato → planilha
 * → o que o Portal leu → mapeamento → pré-visualização (nada gravado) →
 * gravar e relatório. Os passos aparecem conforme a pessoa avança; mudar um
 * passo de cima invalida os de baixo, para a pré-visualização nunca mostrar
 * uma conta que não é a que vai ser gravada.
 */
export function TelaImportacaoDeLancamentos({
  clientes,
  mapeamentos: mapeamentosIniciais,
}: {
  clientes: ClienteParaImportar[];
  mapeamentos: MapeamentoSalvo[];
}) {
  const campoArquivo = useRef<HTMLInputElement>(null);
  const [clienteId, setClienteId] = useState(clientes.length === 1 ? clientes[0].id : "");
  const cliente = clientes.find((c) => c.id === clienteId) ?? null;
  const [contratoId, setContratoId] = useState(cliente?.contratos.length === 1 ? cliente.contratos[0].id : "");
  const contrato = cliente?.contratos.find((c) => c.id === contratoId) ?? null;
  const [mapeamentos, setMapeamentos] = useState(mapeamentosIniciais);
  const doCliente = mapeamentos.filter((m) => m.contratanteId === clienteId);
  const [mapeamentoId, setMapeamentoId] = useState("");

  const [arquivo, setArquivo] = useState<File | null>(null);
  const [leitura, setLeitura] = useState<LeituraDoArquivo | null>(null);
  const [mapa, setMapa] = useState<Mapeamento | null>(null);
  const [previa, setPrevia] = useState<PreVisualizacao | null>(null);
  const [previaDoMapa, setPreviaDoMapa] = useState<string | null>(null);
  const [relatorio, setRelatorio] = useState<RelatorioFinal | null>(null);
  const [nomeDoMapeamento, setNomeDoMapeamento] = useState("");

  const [lendo, iniciarLeitura] = useTransition();
  const [calculando, iniciarCalculo] = useTransition();
  const [gravando, iniciarGravacao] = useTransition();
  const [salvando, iniciarSalvamento] = useTransition();

  const previaAtual = previa !== null && previaDoMapa === JSON.stringify(mapa);

  function limparDaPlanilhaParaBaixo() {
    setArquivo(null);
    setLeitura(null);
    setMapa(null);
    setPrevia(null);
    setRelatorio(null);
    if (campoArquivo.current) campoArquivo.current.value = "";
  }

  function escolherCliente(id: string) {
    setClienteId(id);
    const novo = clientes.find((c) => c.id === id);
    setContratoId(novo?.contratos.length === 1 ? novo.contratos[0].id : "");
    setMapeamentoId("");
    limparDaPlanilhaParaBaixo();
  }

  function formulario(extra: Record<string, string> = {}) {
    const fd = new FormData();
    if (arquivo) fd.append("arquivo", arquivo);
    fd.append("contrato", contratoId);
    for (const [k, v] of Object.entries(extra)) fd.append(k, v);
    return fd;
  }

  function ler(novo: File, idDoMapeamento = mapeamentoId) {
    setArquivo(novo);
    setLeitura(null);
    setMapa(null);
    setPrevia(null);
    setRelatorio(null);
    iniciarLeitura(async () => {
      const fd = new FormData();
      fd.append("arquivo", novo);
      fd.append("contrato", contratoId);
      if (idDoMapeamento) fd.append("mapeamentoId", idDoMapeamento);
      const r = await lerArquivoDeLancamentos(fd);
      if (!r.ok) {
        toast.error(r.erro);
        setArquivo(null);
        if (campoArquivo.current) campoArquivo.current.value = "";
        return;
      }
      setLeitura(r.dados);
      setMapa(r.dados.sugestao);
      setNomeDoMapeamento(r.dados.mapeamentoUsado?.nome ?? `Livro caixa — ${cliente?.nome ?? ""}`.trim());
    });
  }

  function mudarMapa(parcial: Partial<Mapeamento>) {
    if (!mapa) return;
    setMapa({ ...mapa, ...parcial });
  }

  function preVisualizar() {
    if (!mapa) return;
    const congelado = JSON.stringify(mapa);
    iniciarCalculo(async () => {
      const r = await preVisualizarImportacao(formulario({ mapeamento: congelado }));
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setPrevia(r.dados);
      setPreviaDoMapa(congelado);
      // Sigla nova: sugere a unidade pelo nome, sem sobrescrever escolha feita.
      const sugeridas = { ...mapa.unidades };
      let mudou = false;
      for (const s of r.dados.siglas) {
        if (sugeridas[s.chave] || !contrato) continue;
        const u = adivinharUnidade(s.sigla, contrato.unidades);
        if (u) {
          sugeridas[s.chave] = u;
          mudou = true;
        }
      }
      if (mudou) setMapa({ ...mapa, unidades: sugeridas });
    });
  }

  function gravar() {
    if (!mapa || !previaAtual) return;
    iniciarGravacao(async () => {
      const r = await gravarImportacao(formulario({ mapeamento: JSON.stringify(mapa) }));
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setRelatorio(r.dados);
      toast.success("Importação gravada.");
    });
  }

  function salvar() {
    if (!mapa || !clienteId) return;
    iniciarSalvamento(async () => {
      const r = await salvarMapeamento({ contratante: clienteId, nome: nomeDoMapeamento, mapeamento: mapa });
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      setMapeamentos((atuais) => [
        { id: r.dados.id, contratanteId: clienteId, nome: r.dados.nome, mapeamento: mapa, atualizadoEm: new Date().toISOString() },
        ...atuais.filter((m) => m.id !== r.dados.id),
      ]);
      setMapeamentoId(r.dados.id);
      toast.success(`Mapeamento salvo: ${r.dados.nome}. Na próxima planilha deste cliente ele já vem escolhido.`);
    });
  }

  function baixarCsv(linhas: readonly LinhaDoRelatorio[], nome: string) {
    const blob = new Blob([relatorioEmCsv(linhas)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!clientes.length) {
    return (
      <p className="superficie px-4 py-5 text-sm text-texto-suave">
        Nenhum contrato ativo no seu alcance. Cadastre o cliente e o contrato em Cadastro › Contratos antes de importar.
      </p>
    );
  }

  // ------------------------------------------------------------------
  // 6. Relatório final
  // ------------------------------------------------------------------
  if (relatorio) {
    const g = relatorio.gravado;
    const fora = relatorio.linhas.filter((l) => l.situacao === "nao_lida" || l.situacao === "mes_fechado");
    const jaEstavam = relatorio.linhas.filter((l) => l.situacao === "ja_importada").length;
    return (
      <div className="grid gap-4">
        <section className="superficie px-4 py-5">
          <h2 className="flex items-center gap-2 font-medium">
            <Check aria-hidden strokeWidth={1.5} className="size-5 text-sucesso" />
            Importação gravada — {relatorio.contrato.cliente}, contrato {relatorio.contrato.numero}
          </h2>
          <p className="mt-1 text-sm text-texto-suave">Arquivo {relatorio.arquivo}.</p>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
            <Numero rotulo="Lançamentos novos" valor={g.lancamentosNovos} />
            <Numero rotulo="Pendentes (sem conta)" valor={g.pendentesNovos} alerta={g.pendentesNovos > 0} />
            <Numero rotulo="Transferências" valor={g.transferenciasNovas} />
            <Numero rotulo="Já estavam no Portal" valor={jaEstavam} />
            <Numero rotulo="Contas novas no plano" valor={g.rubricasNovas} />
            <Numero rotulo="Fornecedores novos" valor={g.fornecedoresNovos} />
            <Numero rotulo="Contas bancárias novas" valor={g.contasNovas} />
            <Numero rotulo="Saldos gravados" valor={g.saldosGravados} />
          </dl>
          {g.saldosForaPorMesFechado > 0 ? (
            <p className="mt-3 text-sm text-texto-suave">
              {g.saldosForaPorMesFechado} saldo(s) ficaram de fora porque o mês já está fechado.
            </p>
          ) : null}
        </section>

        <LinhasDeFora linhas={fora} titulo={fora.length ? `${fora.length} linha(s) ficaram de fora` : "Nenhuma linha ficou de fora."} />

        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => baixarCsv(relatorio.linhas, `importacao-${relatorio.contrato.numero}.csv`)}>
            <Download aria-hidden strokeWidth={1.5} className="size-4" />
            Baixar o relatório (CSV)
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/admin/alimentacoes/fechamento?contrato=${contratoId}`}>Ver as pendências no fechamento</Link>
          </Button>
          <Button type="button" variant="outline" onClick={limparDaPlanilhaParaBaixo}>
            Importar outra planilha
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      {/* 1. Cliente e contrato */}
      <Passo numero={1} titulo="Cliente e contrato">
        <div className="grid gap-4 sm:grid-cols-2">
          <Rotulado id="cliente" rotulo="Cliente">
            <select id="cliente" className={CLASSE_SELECT} value={clienteId} onChange={(e) => escolherCliente(e.target.value)}>
              <option value="">Escolha o cliente</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </Rotulado>
          <Rotulado id="contrato" rotulo="Contrato">
            <select
              id="contrato"
              className={CLASSE_SELECT}
              value={contratoId}
              disabled={!cliente}
              onChange={(e) => {
                setContratoId(e.target.value);
                limparDaPlanilhaParaBaixo();
              }}
            >
              <option value="">Escolha o contrato</option>
              {cliente?.contratos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.numero} · {c.unidades.length === 1 ? c.unidades[0].nome : `${c.unidades.length} propriedades`}
                </option>
              ))}
            </select>
          </Rotulado>
        </div>
      </Passo>

      {/* 2. Planilha */}
      <Passo numero={2} titulo="Planilha" desabilitado={!contrato}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Rotulado id="arquivo" rotulo="Arquivo (.xlsx ou .csv)">
            <input
              ref={campoArquivo}
              id="arquivo"
              type="file"
              accept=".xlsx,.csv,.xls"
              disabled={!contrato || lendo}
              className="block w-full text-sm file:mr-3 file:h-11 file:rounded-md file:border file:border-borda-campo file:bg-fundo-alt file:px-3 file:text-sm"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) ler(f);
              }}
            />
          </Rotulado>
          <Rotulado id="mapeamento-salvo" rotulo="Mapeamento">
            <select
              id="mapeamento-salvo"
              className={CLASSE_SELECT}
              value={mapeamentoId}
              disabled={!contrato || lendo}
              onChange={(e) => {
                setMapeamentoId(e.target.value);
                if (arquivo) ler(arquivo, e.target.value);
              }}
            >
              <option value="">{doCliente.length ? `O mais recente (${doCliente[0].nome})` : "Nenhum salvo: o Portal adivinha pelo cabeçalho"}</option>
              {doCliente.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </Rotulado>
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-texto-suave">
          Cliente novo? Mande o modelo, com as instruções e um plano de contas de exemplo.
          <a
            href="/api/importacao/modelo"
            className="inline-flex min-h-11 items-center gap-1 text-acao underline-offset-2 hover:underline"
            download
          >
            <FileSpreadsheet aria-hidden strokeWidth={1.5} className="size-4" />
            Baixar o modelo em branco
          </a>
        </p>
        <p className="mt-1 text-xs text-texto-suave">
          Arquivo .xls (Excel 97-2003) ainda não é lido: abra no Excel e use Salvar como .xlsx.
        </p>
        {lendo ? <p className="mt-3 text-sm text-texto-suave">Lendo a planilha…</p> : null}
      </Passo>

      {/* 3. O que o Portal leu */}
      {leitura && mapa ? (
        <Passo numero={3} titulo="O que o Portal leu">
          <p className="mb-3 text-sm text-texto-suave">
            {leitura.abas.length} aba(s) em <strong className="text-texto">{leitura.arquivo}</strong>. Marque as que são
            de lançamento e confira se as colunas e as primeiras linhas estão certas.
            {leitura.mapeamentoUsado ? ` Usando o mapeamento salvo "${leitura.mapeamentoUsado.nome}".` : ""}
          </p>
          {leitura.colunasPerdidas.length ? (
            <Aviso>
              O mapeamento salvo aponta colunas que não existem nesta planilha: {leitura.colunasPerdidas.join(", ")}. O Portal
              adivinhou de novo — confira no passo 4.
            </Aviso>
          ) : null}
          <div className="grid gap-3">
            {leitura.abas.map((aba) => {
              const chave = comparavel(aba.nome);
              const lida = !mapa.abasIgnoradas.includes(chave) && !!aba.cabecalho && !aba.ehPlano;
              return (
                <details key={aba.nome} className="superficie" open={lida}>
                  <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                    <span className="font-medium">{aba.nome}</span>
                    <span className="text-texto-suave">
                      {aba.ehPlano
                        ? "plano de contas"
                        : aba.cabecalho
                          ? `${aba.linhasComDado} linha(s) depois do cabeçalho (linha ${aba.cabecalho.linha + 1})`
                          : "sem cabeçalho de lançamentos"}
                    </span>
                    <span className="ml-auto text-xs font-medium">{aba.ehPlano ? "Plano" : lida ? "Lançamentos" : "Ignorada"}</span>
                  </summary>
                  <div className="border-t border-borda px-4 py-3">
                    {aba.cabecalho && !aba.ehPlano ? (
                      <label className="mb-3 flex min-h-11 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-4"
                          checked={lida}
                          onChange={(e) =>
                            mudarMapa({
                              abasIgnoradas: e.target.checked
                                ? mapa.abasIgnoradas.filter((a) => a !== chave)
                                : [...mapa.abasIgnoradas, chave],
                            })
                          }
                        />
                        Ler os lançamentos desta aba
                      </label>
                    ) : null}
                    <Amostra linhas={aba.amostra} />
                  </div>
                </details>
              );
            })}
          </div>
        </Passo>
      ) : null}

      {/* 4. Mapeamento */}
      {leitura && mapa && contrato ? (
        <Passo numero={4} titulo="De qual coluna vem cada campo">
          <p className="mb-4 text-sm text-texto-suave">O Portal adivinhou pelo nome do cabeçalho. Corrija o que estiver errado.</p>

          <fieldset className="mb-4">
            <legend className="mb-2 text-sm font-medium">Valor</legend>
            <div className="flex flex-wrap gap-x-6">
              <Opcao nome="valor" marcado={mapa.valor === "duas_colunas"} aoMarcar={() => mudarMapa({ valor: "duas_colunas" })}>
                Duas colunas: entrada e saída
              </Opcao>
              <Opcao nome="valor" marcado={mapa.valor === "coluna_com_sinal"} aoMarcar={() => mudarMapa({ valor: "coluna_com_sinal" })}>
                Uma coluna com sinal (negativo é saída)
              </Opcao>
            </div>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...CAMPOS_FIXOS, ...(mapa.valor === "duas_colunas" ? (["entrada", "saida"] as Campo[]) : (["valor"] as Campo[]))].map((campo) => (
              <Rotulado key={campo} id={`campo-${campo}`} rotulo={ROTULOS_DOS_CAMPOS[campo]}>
                <SeletorDeColuna
                  id={`campo-${campo}`}
                  valor={mapa.colunas[campo]}
                  colunas={leitura.colunas}
                  obrigatorio={campo === "data" || campo === "valor" || campo === "entrada" || campo === "saida"}
                  aoMudar={(chave) => mudarMapa({ colunas: { ...mapa.colunas, [campo]: chave } })}
                />
              </Rotulado>
            ))}
          </div>

          <fieldset className="mt-6">
            <legend className="mb-2 text-sm font-medium">Propriedade</legend>
            <div className="flex flex-wrap gap-x-6">
              <Opcao nome="propriedade" marcado={mapa.propriedade === "sufixo"} aoMarcar={() => mudarMapa({ propriedade: "sufixo" })}>
                Sigla no fim do nome da conta — &quot;1.Pessoal (JA)&quot;
              </Opcao>
              <Opcao nome="propriedade" marcado={mapa.propriedade === "coluna"} aoMarcar={() => mudarMapa({ propriedade: "coluna" })}>
                Coluna própria
              </Opcao>
              <Opcao nome="propriedade" marcado={mapa.propriedade === "unica"} aoMarcar={() => mudarMapa({ propriedade: "unica" })}>
                O contrato tem uma propriedade só
              </Opcao>
            </div>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {mapa.propriedade === "coluna" ? (
                <Rotulado id="campo-propriedade" rotulo="Coluna da propriedade">
                  <SeletorDeColuna
                    id="campo-propriedade"
                    valor={mapa.colunas.propriedade}
                    colunas={leitura.colunas}
                    obrigatorio
                    aoMudar={(chave) => mudarMapa({ colunas: { ...mapa.colunas, propriedade: chave } })}
                  />
                </Rotulado>
              ) : null}
              {mapa.propriedade === "unica" ? (
                <Rotulado id="unidade-unica" rotulo="Propriedade">
                  <SeletorDeUnidade
                    id="unidade-unica"
                    valor={mapa.unidades["*"]}
                    unidades={contrato.unidades}
                    aoMudar={(u) => mudarMapa({ unidades: { ...mapa.unidades, "*": u } })}
                  />
                </Rotulado>
              ) : null}
            </div>
            {mapa.propriedade !== "unica" && previa?.siglas.length ? (
              <div className="mt-4">
                <p className="mb-2 text-sm">Cada sigla é qual propriedade do contrato?</p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {previa.siglas.map((s) => (
                    <Rotulado key={s.chave} id={`sigla-${s.chave}`} rotulo={`${s.sigla} (${s.linhas} linha${s.linhas === 1 ? "" : "s"})`}>
                      <SeletorDeUnidade
                        id={`sigla-${s.chave}`}
                        valor={mapa.unidades[s.chave]}
                        unidades={contrato.unidades}
                        aoMudar={(u) => mudarMapa({ unidades: { ...mapa.unidades, [s.chave]: u } })}
                      />
                    </Rotulado>
                  ))}
                </div>
              </div>
            ) : null}
          </fieldset>

          <div className="mt-6 flex flex-wrap items-end gap-3 border-t border-borda pt-4">
            <div className="min-w-64 flex-1">
              <Rotulado id="nome-mapeamento" rotulo="Salvar este mapeamento para o cliente, com o nome">
                <input
                  id="nome-mapeamento"
                  className={CLASSE_INPUT}
                  value={nomeDoMapeamento}
                  maxLength={80}
                  onChange={(e) => setNomeDoMapeamento(e.target.value)}
                />
              </Rotulado>
            </div>
            <Button type="button" variant="outline" className="h-11" disabled={salvando || !nomeDoMapeamento.trim()} onClick={salvar}>
              {salvando ? "Salvando…" : "Salvar mapeamento"}
            </Button>
          </div>

          <div className="mt-6">
            <Button type="button" className="h-11" disabled={calculando} onClick={preVisualizar}>
              {calculando ? "Calculando…" : previa ? "Atualizar a pré-visualização" : "Pré-visualizar"}
            </Button>
          </div>
        </Passo>
      ) : null}

      {/* 5. Pré-visualização */}
      {previa ? (
        <Passo numero={5} titulo="Pré-visualização — nada foi gravado">
          {!previaAtual ? (
            <Aviso>O mapeamento mudou depois desta conta. Atualize a pré-visualização antes de gravar.</Aviso>
          ) : null}
          <div className={cn("grid gap-4", !previaAtual && "opacity-60")}>
            <dl className="grid gap-3 text-sm sm:grid-cols-4">
              <Numero rotulo="Lançamentos a gravar" valor={previa.resumo.lancamentos} />
              <Numero rotulo="Entradas" valor={reais(previa.resumo.entradas)} />
              <Numero rotulo="Saídas" valor={reais(previa.resumo.saidas)} />
              <Numero
                rotulo="Transferências reconhecidas"
                valor={previa.resumo.transferencias}
                detalhe={previa.resumo.transferencias ? `${reais(previa.resumo.valorTransferido)} — não contam como entrada nem saída` : undefined}
              />
              <Numero
                rotulo="Sem conta (entram pendentes)"
                valor={previa.resumo.pendentes}
                alerta={previa.resumo.pendentes > 0}
                detalhe={previa.resumo.pendentes ? "aparecem nas pendências do fechamento" : undefined}
              />
              <Numero rotulo="Fornecedores novos" valor={previa.resumo.fornecedoresNovos.length} />
              <Numero rotulo="Já estavam no Portal" valor={previa.resumo.jaImportadas} detalhe={previa.resumo.jaImportadas ? "não duplicam" : undefined} />
              <Numero rotulo="Linhas não lidas" valor={previa.resumo.naoLidas} alerta={previa.resumo.naoLidas > 0} />
            </dl>

            <ul className="grid gap-1 text-sm text-texto-suave">
              <li>
                Abas lidas: {previa.abasLidas.join(", ") || "nenhuma"} · contrato {previa.contrato.numero} de {previa.contrato.cliente}.
              </li>
              <li>
                Entradas e saídas somam os lançamentos com conta e os pendentes; {previa.resumo.classificados} já entram com conta.
              </li>
              {previa.resumo.contasDoPlanoNovas.length ? (
                <li>{previa.resumo.contasDoPlanoNovas.length} conta(s)/subconta(s) novas no plano do cliente.</li>
              ) : null}
              {previa.resumo.contasBancariasNovas.length ? (
                <li>Contas bancárias novas: {previa.resumo.contasBancariasNovas.join(", ")}.</li>
              ) : null}
              {previa.aGravar.saldos ? <li>{previa.aGravar.saldos} saldo(s) de abertura de conta bancária a gravar.</li> : null}
              {previa.resumo.mesFechado ? <li>{previa.resumo.mesFechado} linha(s) de mês já fechado ficam de fora.</li> : null}
              {previa.resumo.pessoasAnonimizadas ? (
                <li>
                  Mão de obra: {previa.resumo.pessoasAnonimizadas} empregado(s) entram como &quot;Funcionário NN&quot;, sem o nome.
                </li>
              ) : null}
              {previa.resumo.semPropriedade ? <li>{previa.resumo.semPropriedade} lançamento(s) com conta entram sem propriedade.</li> : null}
            </ul>

            {previa.avisosDeSaldo.length ? (
              <Aviso>
                <p className="font-medium">Saldos da planilha que não fecham</p>
                <ul className="mt-1 list-disc pl-5">
                  {previa.avisosDeSaldo.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </Aviso>
            ) : null}

            {previa.planoNaoLido.length ? (
              <p className="text-sm text-texto-suave">
                Na aba do plano, {previa.planoNaoLido.length} linha(s) não parecem conta e ficaram de fora:{" "}
                {previa.planoNaoLido.map((l) => `linha ${l.linha} ("${l.texto}")`).join("; ")}.
              </p>
            ) : null}

            {previa.resumo.contasDoPlanoNovas.length || previa.resumo.fornecedoresNovos.length ? (
              <details className="superficie">
                <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">Ver o que é novo no plano e nos fornecedores</summary>
                <div className="grid gap-4 border-t border-borda px-4 py-3 text-sm sm:grid-cols-2">
                  <div>
                    <p className="mb-1 font-medium">Plano de contas</p>
                    <ul className="grid gap-0.5">
                      {previa.resumo.contasDoPlanoNovas.map((c) => (
                        <li key={`${c.natureza}${c.conta}${c.subconta ?? ""}`}>
                          {c.conta}
                          {c.subconta ? ` › ${c.subconta}` : ""}{" "}
                          <span className="text-texto-suave">({c.natureza === "receita" ? "entrada" : "saída"})</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-1 font-medium">Fornecedores</p>
                    <ul className="grid gap-0.5">
                      {previa.resumo.fornecedoresNovos.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </details>
            ) : null}

            <LinhasDeFora
              linhas={previa.linhas.filter((l) => l.situacao === "nao_lida")}
              titulo={previa.resumo.naoLidas ? `${previa.resumo.naoLidas} linha(s) que o Portal não conseguiu ler` : "Todas as linhas foram lidas."}
            />

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="h-11"
                disabled={!previaAtual || gravando || (previa.aGravar.lancamentos === 0 && previa.aGravar.saldos === 0 && previa.resumo.contasDoPlanoNovas.length === 0)}
                onClick={gravar}
              >
                {gravando ? "Gravando…" : `Gravar ${previa.aGravar.lancamentos} lançamento${previa.aGravar.lancamentos === 1 ? "" : "s"}`}
              </Button>
              <Button type="button" variant="outline" className="h-11" onClick={() => baixarCsv(previa.linhas, "pre-visualizacao.csv")}>
                <Download aria-hidden strokeWidth={1.5} className="size-4" />
                Baixar a lista linha a linha (CSV)
              </Button>
            </div>
          </div>
        </Passo>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------------
// Peças
// ---------------------------------------------------------------------

function Passo({
  numero,
  titulo,
  desabilitado,
  children,
}: {
  numero: number;
  titulo: string;
  desabilitado?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`passo-${numero}`} className={cn("superficie px-4 py-5 sm:px-5", desabilitado && "opacity-60")}>
      <h2 id={`passo-${numero}`} className="mb-4 font-medium">
        <span className="text-texto-suave">{numero}.</span> {titulo}
      </h2>
      {children}
    </section>
  );
}

function Rotulado({ id, rotulo, children }: { id: string; rotulo: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {rotulo}
      </label>
      {children}
    </div>
  );
}

function Opcao({ nome, marcado, aoMarcar, children }: { nome: string; marcado: boolean; aoMarcar: () => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm">
      <input type="radio" name={nome} className="size-4" checked={marcado} onChange={aoMarcar} />
      {children}
    </label>
  );
}

function SeletorDeColuna({
  id,
  valor,
  colunas,
  obrigatorio,
  aoMudar,
}: {
  id: string;
  valor: string | undefined;
  colunas: { chave: string; nome: string }[];
  obrigatorio?: boolean;
  aoMudar: (chave: string | undefined) => void;
}) {
  return (
    <select id={id} className={CLASSE_SELECT} value={valor ?? ""} onChange={(e) => aoMudar(e.target.value || undefined)}>
      <option value="">{obrigatorio ? "Escolha a coluna" : "A planilha não tem"}</option>
      {colunas.map((c) => (
        <option key={c.chave} value={c.chave}>
          {c.nome}
        </option>
      ))}
    </select>
  );
}

function SeletorDeUnidade({
  id,
  valor,
  unidades,
  aoMudar,
}: {
  id: string;
  valor: string | undefined;
  unidades: { id: string; nome: string }[];
  aoMudar: (id: string) => void;
}) {
  return (
    <select id={id} className={CLASSE_SELECT} value={valor ?? ""} onChange={(e) => aoMudar(e.target.value)}>
      <option value="">Escolha a propriedade</option>
      {unidades.map((u) => (
        <option key={u.id} value={u.id}>
          {u.nome}
        </option>
      ))}
    </select>
  );
}

function Amostra({ linhas }: { linhas: { linha: number; celulas: CelulaBruta[] }[] }) {
  const colunas = useMemo(() => Math.max(0, ...linhas.map((l) => l.celulas.length)), [linhas]);
  if (!linhas.length) return <p className="text-sm text-texto-suave">Aba vazia.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-xs">
        <tbody>
          {linhas.map((l, i) => (
            <tr key={l.linha} className={cn("border-b border-borda", i === 0 && "bg-fundo-alt font-medium")}>
              <th scope="row" className="px-2 py-1.5 text-left font-normal text-texto-suave tabular-nums">
                {l.linha}
              </th>
              {Array.from({ length: colunas }, (_, c) => (
                <td key={c} className="max-w-56 truncate px-2 py-1.5">
                  {l.celulas[c] === null || l.celulas[c] === undefined ? "" : String(l.celulas[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const LIMITE_NA_TELA = 200;

function LinhasDeFora({ linhas, titulo }: { linhas: LinhaDoRelatorio[]; titulo: string }) {
  if (!linhas.length) return <p className="text-sm text-texto-suave">{titulo}</p>;
  return (
    <div className="overflow-hidden superficie">
      <p className="flex items-center gap-2 border-b border-borda bg-fundo-alt px-4 py-2 text-sm font-medium">
        <AlertTriangle aria-hidden strokeWidth={1.5} className="size-4 text-alerta" />
        {titulo}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-borda text-left text-xs text-texto-suave">
              <th scope="col" className="px-4 py-2 font-medium">Aba e linha</th>
              <th scope="col" className="px-4 py-2 font-medium">Data</th>
              <th scope="col" className="px-4 py-2 font-medium">Descrição</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Valor</th>
              <th scope="col" className="px-4 py-2 font-medium">Por quê</th>
            </tr>
          </thead>
          <tbody>
            {linhas.slice(0, LIMITE_NA_TELA).map((l) => (
              <tr key={`${l.aba}-${l.linha}`} className="border-b border-borda last:border-0">
                <td className="whitespace-nowrap px-4 py-2">
                  {l.aba}, {l.linha}
                </td>
                <td className="whitespace-nowrap px-4 py-2 tabular-nums">{dataBr(l.data)}</td>
                <td className="px-4 py-2">{l.descricao || "—"}</td>
                <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                  {l.valor === null ? "—" : reais(Math.round(l.valor * 100))}
                </td>
                <td className="px-4 py-2">{l.motivo ?? ROTULOS_DA_SITUACAO[l.situacao]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {linhas.length > LIMITE_NA_TELA ? (
        <p className="border-t border-borda px-4 py-2 text-xs text-texto-suave">
          Mostrando {LIMITE_NA_TELA} de {linhas.length}. A lista inteira está no CSV.
        </p>
      ) : null}
    </div>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-3 flex gap-2 rounded-md border border-borda bg-fundo-alt px-3 py-2 text-sm">
      <AlertTriangle aria-hidden strokeWidth={1.5} className="mt-0.5 size-4 shrink-0 text-alerta" />
      <div>{children}</div>
    </div>
  );
}

function Numero({ rotulo, valor, alerta, detalhe }: { rotulo: string; valor: number | string; alerta?: boolean; detalhe?: string }) {
  return (
    <div>
      <dt className="text-xs text-texto-suave">{rotulo}</dt>
      <dd className={cn("mt-0.5 text-lg font-semibold tabular-nums", alerta && "text-alerta")}>{valor}</dd>
      {detalhe ? <dd className="text-xs text-texto-suave">{detalhe}</dd> : null}
    </div>
  );
}

