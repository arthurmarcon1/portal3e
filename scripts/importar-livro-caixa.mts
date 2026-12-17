#!/usr/bin/env node
/**
 * Importa o livro caixa de uma fazenda em planilha (roadmap Bica).
 *
 *   npm run livro-caixa:importar -- plano       --planilha="<caminho>.xlsx"
 *   npm run livro-caixa:importar -- lancamentos --planilha="<caminho>.xlsx"
 *
 * `plano`        o plano de contas UNIFICADO (sem a duplicação por propriedade),
 *                completado com o que o livro caixa usa, e os fornecedores.
 * `lancamentos`  tudo do `plano`, mais as contas bancárias, os saldos de
 *                abertura e os lançamentos de jan–nov, com a CONFERÊNCIA dos
 *                totais antes de gravar.
 *
 * **Sem `--gravar`, só simula**: lê a planilha e imprime o relatório — nada
 * sai da máquina. Para gravar (SÓ no projeto dev, decisão de 2026-12-14):
 *
 *   npm run livro-caixa:importar -- lancamentos --planilha="…" --gravar \
 *     --dev-confirmado=<SUPABASE_PROJECT_REF do .env.local> \
 *     --mapa="<arquivo FORA do repositório>.json" \
 *     --contratante=<uuid> --contrato=<uuid> --usuario=<uuid> \
 *     --propriedade-BC=<uuid da unidade> --propriedade-SGF-INV=<uuid da unidade> \
 *     --conferido=<resultado do Portal em reais, ex. -1234.56>
 *
 * Guardas da gravação, todas antes de tocar em qualquer coisa:
 *
 * 1. **A planilha não entra no git**: caminho por parâmetro; recusa planilha
 *    dentro do repositório que o git não ignore.
 * 2. **Mão de obra anonimizada antes de tudo**: logo depois da leitura, cada
 *    funcionário vira "Funcionário NN" (o mesmo nome, o mesmo rótulo) no
 *    fornecedor e no referente. Valores, datas, contas e subcontas ficam
 *    iguais. O mapa nome → rótulo vai para `--mapa`, fora do repositório,
 *    chmod 600 — nunca para o banco nem para o git.
 * 3. **Alvo só o dev**: `--dev-confirmado` tem de repetir o
 *    `SUPABASE_PROJECT_REF` de `.env.local`; a URL vem do link do Supabase
 *    (`supabase/.temp/pooler-url`) + `SUPABASE_DB_PASSWORD`. Recusa se
 *    `PROD_DB` estiver exportada e recusa o ref da produção pelo nome.
 * 4. **Cliente, contrato, propriedades e usuário existem no alvo** e se
 *    pertencem; o script mostra os nomes antes de gravar.
 * 5. **Conferência**: com qualquer linha sem destino (problema), não grava; a
 *    conta tem de fechar (Portal + de fora = movimentos limpos). E
 *    `--conferido` tem de ser o resultado do Portal que a simulação mostrou —
 *    quem grava leu os totais. Nunca se ajusta nada para fechar a conta.
 * 6. **Idempotente**: `on conflict` em tudo, numa transação só. Rodar de novo
 *    não duplica.
 *
 * `--ensaio` grava e DESFAZ (a transação termina em rollback): prova o SQL
 * contra um banco de verdade sem deixar nada. Só com planilha sintética (que
 * tenha uma aba "ENSAIO"), e aí pode apontar para o dev — dado real não passa.
 *
 * Decisões que este script aplica (docs/06, "Livro caixa da fazenda"):
 * - conta/subconta usada no livro e ausente na aba do plano entra no plano;
 * - "38.Frete BICA-SGF" vira a subconta "Frete entre propriedades" de
 *   Aquisição de Animais, sem propriedade no lançamento;
 * - sem conta: aplicação, resgate, saque, "Caixa" e empréstimo/devolução são
 *   transferência; o resto fica de fora, listado.
 *
 * Lógica de leitura (pura, testada): src/features/importacao-livro-caixa/.
 */
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import ExcelJS from "exceljs";

import {
  anonimizarMaoDeObra,
  chavesDeImportacao,
  classificarLancamentos,
  comparavel,
  completarComOLivro,
  comSubconta,
  formaDaPlanilha,
  fornecedoresDistintos,
  lerAbaMensal,
  parecePessoaFisica,
  texto,
  totaisDaPlanilha,
  unificarPlano,
  type Celula,
  type LancamentoLido,
  type SaldoLido,
} from "../src/features/importacao-livro-caixa/livro-caixa.ts";

const VERMELHO = "\x1b[31m";
const AMARELO = "\x1b[33m";
const VERDE = "\x1b[32m";
const FORTE = "\x1b[1m";
const FIM = "\x1b[0m";

/** A URL do banco tem a senha: nunca sai em mensagem nenhuma. */
function semSegredo(textoLivre: string): string {
  let limpo = textoLivre;
  const senha = process.env.SUPABASE_DB_PASSWORD;
  for (const segredo of [process.env.PROD_DB, senha, senha && encodeURIComponent(senha)]) {
    if (segredo) limpo = limpo.split(segredo).join("<segredo>");
  }
  limpo = limpo.replace(/postgres(ql)?:\/\/[^\s"']+/g, "<url do banco>");
  return limpo.replace(/^npm notice.*$/gm, "").trim();
}

function abortar(mensagem: string, detalhe?: string): never {
  process.stderr.write(`\n${VERMELHO}${FORTE}  ${mensagem}${FIM}\n${detalhe ? `\n${semSegredo(detalhe)}\n` : ""}\n`);
  process.exit(1);
}

/** O binário do projeto, não `npx`: o npx ecoa o comando — com a URL e a senha — na saída. */
const SUPABASE = path.join(process.cwd(), "node_modules", ".bin", "supabase");

// ---------------------------------------------------------------------
// Decisões (docs/06, 2026-12-09)
// ---------------------------------------------------------------------
const FRETE_ENTRE_PROPRIEDADES = { conta: "38.Frete BICA-SGF", destino: "d_aquisicao_de_animais", nome: "Frete entre propriedades" };
const tambemTransferencia = (l: LancamentoLido) => {
  const r = comparavel(l.referente);
  return r === "caixa" || /\bemprestimo\b/.test(r);
};
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

// ---------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------
const [comando, ...resto] = process.argv.slice(2);
const args: Record<string, string> = Object.fromEntries(
  resto.map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    if (!m) abortar(`Argumento não reconhecido: ${a}`);
    return [m[1], m[2] ?? "true"];
  }),
);
if (comando !== "plano" && comando !== "lancamentos") {
  abortar("Diga o que importar: plano ou lancamentos.", 'Uso: npm run livro-caixa:importar -- plano --planilha="<caminho>.xlsx"');
}
const planilha = args.planilha;
if (!planilha || !existsSync(planilha)) abortar("Planilha não encontrada.", `--planilha=${planilha ?? "(vazio)"}`);
const absoluto = path.resolve(planilha);
if (absoluto.startsWith(process.cwd() + path.sep) && spawnSync("git", ["check-ignore", "-q", absoluto]).status !== 0) {
  abortar("A planilha está dentro do repositório e o git não a ignora.", "Dado real de cliente não entra no git. Mova-a para fora.");
}

// ---------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------
function valor(celula: ExcelJS.Cell): Celula {
  const v = celula.value as unknown;
  if (v === null || v === undefined) return null;
  if (v instanceof Date || typeof v !== "object") return v as Celula;
  const o = v as { result?: unknown; text?: string; richText?: { text: string }[] };
  if (o.result !== undefined) return (o.result as Celula) ?? null;
  if (o.richText) return o.richText.map((r) => r.text).join("");
  if (o.text !== undefined) return o.text;
  return null;
}
function linhasDa(aba: ExcelJS.Worksheet, colunas: number): Celula[][] {
  const linhas: Celula[][] = [];
  for (let i = 1; i <= aba.rowCount; i++) {
    const row = aba.getRow(i);
    const celulas: Celula[] = [];
    for (let c = 1; c <= colunas; c++) celulas.push(valor(row.getCell(c)));
    linhas.push(celulas);
  }
  return linhas;
}

const livro = new ExcelJS.Workbook();
await livro.xlsx.readFile(planilha);
const abaPlano = livro.getWorksheet("Plano de Contas");
if (!abaPlano) abortar('A planilha não tem a aba "Plano de Contas".');
const doPlano = unificarPlano(linhasDa(abaPlano, 2).map(([conta, subconta], i) => ({ linha: i + 1, conta, subconta })));

const lancamentos: (LancamentoLido & { aba: string })[] = [];
const saldos: (SaldoLido & { aba: string })[] = [];
for (const mes of MESES) {
  const aba = livro.getWorksheet(mes);
  if (!aba) continue;
  const lida = lerAbaMensal(linhasDa(aba, 9));
  lancamentos.push(...lida.lancamentos.map((l) => ({ ...l, aba: mes })));
  // Saldo de abertura só dos meses com lançamento: mês vazio não ganha nada inventado.
  if (lida.lancamentos.length) saldos.push(...lida.saldosIniciais.map((s) => ({ ...s, aba: mes })));
}

// Nome de empregado não entra no Portal (decisão de 2026-12-14): antes de
// qualquer outra coisa, a mão de obra vira "Funcionário NN".
const ehMaoDeObra = (l: LancamentoLido) => /\bmao de obra\b/.test(comparavel(l.conta));
const anonimo = anonimizarMaoDeObra(lancamentos, ehMaoDeObra);
lancamentos.splice(0, lancamentos.length, ...(anonimo.lancamentos as (LancamentoLido & { aba: string })[]));

const completo = completarComOLivro(doPlano, lancamentos);
const { plano, chave: chaveDoFrete } = comSubconta(completo.plano, FRETE_ENTRE_PROPRIEDADES.destino, FRETE_ENTRE_PROPRIEDADES.nome);
const fornecedores = fornecedoresDistintos(lancamentos);
const classificacao = classificarLancamentos(
  lancamentos,
  plano,
  new Map([[comparavel(FRETE_ENTRE_PROPRIEDADES.conta), chaveDoFrete]]),
  tambemTransferencia,
);
const contasBancarias = [
  ...new Map(
    [...saldos.map((s) => s.conta), ...lancamentos.map((l) => l.caixa)]
      .map((n) => texto(n))
      .filter(Boolean)
      .map((n) => [n.toLowerCase(), n] as const),
  ).values(),
].sort((a, b) => a.localeCompare(b, "pt-BR"));

// ---------------------------------------------------------------------
// Relatório (terminal de quem roda; nunca arquivo nem git)
// ---------------------------------------------------------------------
const reais = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2 });
const out: string[] = [];
const p = (linha = "") => out.push(linha);
const onde = (l: LancamentoLido & { aba?: string }) => `${l.aba ?? "?"}, linha ${l.linha}`;

const subcontas = plano.contas.reduce((n, c) => n + c.subcontas.length, 0);
p(`${FORTE}Plano de contas${FIM}`);
p(`  na planilha: ${doPlano.contasNaPlanilha} contas · unificado: ${plano.contas.length} contas (${plano.contas.filter((c) => c.natureza === "despesa").length} de despesa, ${plano.contas.filter((c) => c.natureza === "receita").length} de receita), ${subcontas} subcontas`);
p(`${FORTE}Contas que só existem numa propriedade${FIM} (${doPlano.contasDeUmLado.length})`);
for (const c of doPlano.contasDeUmLado) p(`  - ${c.conta} (${c.natureza}) — só ${c.lado}`);
p(`${FORTE}Subcontas que só existem de um lado${FIM} (${doPlano.subcontasDeUmLado.length}) — conferir`);
for (const s of doPlano.subcontasDeUmLado) p(`  - ${s.conta} › ${s.subconta} — só ${s.lado}`);
p(`${FORTE}Vindas do livro caixa${FIM} (usadas nos lançamentos, ausentes na aba do plano) (${completo.vindas.length})`);
for (const v of completo.vindas) p(`  - ${v.conta}${v.contaNova ? " (conta nova)" : ""} › ${v.subconta} — ${v.lancamentos} lançamento(s)`);
p(`${FORTE}Frete entre propriedades${FIM}: "${FRETE_ENTRE_PROPRIEDADES.conta}" → ${chaveDoFrete}`);
if (doPlano.ilegiveis.length) {
  p(`${AMARELO}${FORTE}Linhas do plano que não se leram${FIM} (${doPlano.ilegiveis.length})`);
  for (const l of doPlano.ilegiveis) p(`  - linha ${l.linha}: ${l.conta} | ${l.subconta}`);
}
p();
p(`${FORTE}Fornecedores${FIM}: ${fornecedores.length} distintos (sem diferença de caixa) · ${FORTE}contas bancárias${FIM}: ${contasBancarias.join(", ")}`);
p();
p(`${FORTE}Mão de obra anonimizada${FIM}: ${anonimo.pessoas.length} empregado(s) → ${anonimo.pessoas.map((x) => `${x.rotulo} (${x.grafias.length} grafia${x.grafias.length > 1 ? "s" : ""})`).join(", ")}`);
p(`  trocas: ${anonimo.trocas.fornecedor} fornecedor(es), ${anonimo.trocas.referente} referente(s); fora das contas de mão de obra: ${anonimo.trocas.foraDaMaoDeObra}`);
const pessoasFisicas = fornecedores.filter((f) => parecePessoaFisica(f));
p(`${FORTE}Pessoas físicas que ficam como fornecedor${FIM} (prestadores — conferir) (${pessoasFisicas.length})`);
for (const f of pessoasFisicas) p(`  - ${f}`);

let resultadoDoPortal = 0;
let contaFechada = false;
if (comando === "lancamentos") {
  const t = totaisDaPlanilha(lancamentos, tambemTransferencia);
  p();
  p(`${FORTE}Conferência (colunas da planilha; transferência pela mesma regra da classificação)${FIM}`);
  p(`  entradas brutas   ${reais(t.entradasBrutas)}`);
  p(`  saídas brutas     ${reais(t.saidasBrutas)}`);
  p(`  transferências    ${reais(t.transferenciasEntrada)} entrada / ${reais(t.transferenciasSaida)} saída`);
  p(`  entradas limpas   ${reais(t.entradasLimpas)}`);
  p(`  saídas limpas     ${reais(t.saidasLimpas)}`);
  p(`  resultado limpo   ${reais(t.resultadoLimpo)}`);
  p(`  lançamentos       ${lancamentos.length} (${[...new Set(lancamentos.map((l) => l.aba))].join(", ")})`);
  p(`  fornecedores      ${fornecedores.length} distintos`);

  const c = classificacao;
  const soma = (xs: { valor: number }[]) => xs.reduce((s, x) => s + Math.round(x.valor * 100), 0);
  const entram = {
    entradas: soma(c.movimentos.filter((m) => m.natureza === "receita")),
    saidas: soma(c.movimentos.filter((m) => m.natureza === "despesa")),
  };
  p();
  p(`${FORTE}O que entra no Portal${FIM} (com as decisões de docs/06)`);
  p(`  movimentos        ${c.movimentos.length}: ${reais(entram.entradas)} de entradas, ${reais(entram.saidas)} de saídas, resultado ${reais(entram.entradas - entram.saidas)}`);
  p(`  transferências    ${c.transferencias.length} (fora dos painéis)`);
  const deFora = {
    entradas: soma(c.semConta.filter((l) => l.entrada !== null).map((l) => ({ valor: l.entrada ?? 0 }))),
    saidas: soma(c.semConta.filter((l) => l.entrada === null).map((l) => ({ valor: l.saida ?? 0 }))),
  };
  const fecha = entram.entradas + deFora.entradas === t.entradasLimpas && entram.saidas + deFora.saidas === t.saidasLimpas;
  p(`  ${fecha ? VERDE : VERMELHO}conta fechada${FIM}     Portal + de fora = limpas da planilha: ${fecha ? "sim" : "NÃO"} (de fora: ${reais(deFora.entradas)} de entradas, ${reais(deFora.saidas)} de saídas)`);
  resultadoDoPortal = entram.entradas - entram.saidas;
  contaFechada = fecha;
  p(`  saldos de abertura ${saldos.length} (${[...new Set(saldos.map((s) => s.aba))].join(", ")})`);
  const foraDoMes = saldos.filter((s) => s.data.slice(0, 7) !== s.competencia.slice(0, 7));
  if (foraDoMes.length) {
    p(`  ${AMARELO}${foraDoMes.length} saldo(s) com data de outro mês na célula${FIM} — vale o mês da aba: ${[...new Set(foraDoMes.map((s) => `${s.aba} (${s.data})`))].join(", ")}`);
  }
  if (c.semConta.length) {
    p(`  ${AMARELO}de fora, sem conta${FIM} ${c.semConta.length} — classificar na planilha ou pela conferência:`);
    for (const l of c.semConta) p(`    - ${onde(l)}: ${l.referente || "(sem referente)"} — ${l.entrada !== null ? "+" : "−"}${reais(Math.round((l.entrada ?? l.saida ?? 0) * 100))}`);
  }
  if (c.formasNaoReconhecidas.length) {
    p(`  forma de pagamento não reconhecida: ${c.formasNaoReconhecidas.length} (fica em branco; o texto vai para a descrição): ${[...new Set(c.formasNaoReconhecidas.map((f) => f.texto))].join(", ")}`);
  }
  if (c.problemas.length) {
    p();
    p(`${VERMELHO}${FORTE}Linhas sem destino — a gravação PARA${FIM} (${c.problemas.length})`);
    for (const x of c.problemas) p(`  - ${onde(x.lancamento)}: ${x.motivo}`);
  }
}
process.stdout.write(`\n${out.join("\n")}\n\n`);

if (args.gravar !== "true") {
  process.stdout.write(`${AMARELO}Simulação: nada foi gravado.${FIM} Para gravar, veja o cabeçalho deste script.\n\n`);
  process.exit(0);
}

// ---------------------------------------------------------------------
// Gravação — guardas 2 a 6
// ---------------------------------------------------------------------
// Alvo: SÓ o projeto dev (decisão do gestor, 2026-12-14 — a Bica entra no dev,
// anonimizada, para a demonstração). Produção é recusada, sempre.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const DEV = process.env.SUPABASE_PROJECT_REF ?? "";
if (!/^[a-z0-9]{20}$/.test(DEV)) abortar("SUPABASE_PROJECT_REF de .env.local vazio: não sei qual é o dev.");
// Produção, recusada pelo nome também: se alguém apontar o .env.local para ela,
// a confirmação acima passaria.
const PRODUCAO = "khdfmxhkrrjfmpokgaqt";
if (DEV === PRODUCAO) abortar("O .env.local aponta para a produção. Este script só grava no dev.");
if (args["dev-confirmado"] !== DEV) {
  abortar(
    "Gravar exige confirmar o projeto dev no comando.",
    `Passe --dev-confirmado=${DEV} (o SUPABASE_PROJECT_REF de .env.local). Qualquer outro projeto — produção — é recusado.`,
  );
}
if (process.env.PROD_DB) abortar("PROD_DB está exportada neste terminal: produção é recusada. Feche o terminal ou faça unset PROD_DB.");
const urlDoPooler = existsSync("supabase/.temp/pooler-url") ? readFileSync("supabase/.temp/pooler-url", "utf8").trim() : "";
const senhaDoBanco = process.env.SUPABASE_DB_PASSWORD ?? "";
if (!urlDoPooler.includes(`postgres.${DEV}@`) || !senhaDoBanco) {
  abortar("O link do Supabase não é o dev, ou falta SUPABASE_DB_PASSWORD em .env.local.", "Rode supabase link --project-ref do dev.");
}
const banco = urlDoPooler.replace(`postgres.${DEV}@`, `postgres.${DEV}:${encodeURIComponent(senhaDoBanco)}@`);
const refDoBanco = DEV;
const ensaio = args.ensaio === "true";
if (ensaio && !livro.getWorksheet("ENSAIO")) {
  abortar("--ensaio só com planilha sintética (com uma aba ENSAIO).", "Ensaio manda os dados ao banco, mesmo desfazendo no fim: dado real não vai.");
}
// O mapa nome → rótulo da mão de obra: fora do git, para poder desfazer.
const mapa = args.mapa ? path.resolve(args.mapa) : "";
if (!ensaio) {
  if (!mapa) abortar("--mapa=<arquivo fora do repositório> é obrigatório: é onde fica quem é cada Funcionário NN.");
  if (mapa.startsWith(process.cwd() + path.sep)) abortar("O mapa da anonimização não pode ficar dentro do repositório.");
  writeFileSync(mapa, `${JSON.stringify({ planilha: absoluto, gerado_em: new Date().toISOString(), pessoas: anonimo.pessoas }, null, 2)}\n`, { mode: 0o600 });
  chmodSync(mapa, 0o600);
  process.stdout.write(`Mapa da anonimização: ${mapa}\n`);
}

const uuid = (nome: string) => {
  const v = args[nome];
  if (!v || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)) abortar(`--${nome}=<uuid> é obrigatório.`);
  return v;
};
const contratante = uuid("contratante");

function consultar(sql: string): Record<string, unknown>[] {
  const r = spawnSync(SUPABASE, ["db", "query", "--db-url", banco!, sql], { encoding: "utf8" });
  if (r.status !== 0) abortar("Consulta ao banco falhou.", `${r.stderr}\n${r.stdout}`);
  const inicio = r.stdout.indexOf("{");
  const fim = r.stdout.lastIndexOf("}");
  return (JSON.parse(r.stdout.slice(inicio, fim + 1)).rows ?? []) as Record<string, unknown>[];
}
const q = (t: string) => `'${t.replace(/'/g, "''")}'`;

const [cliente] = consultar(`select id, nome from contratantes where id = ${q(contratante)}`);
if (!cliente) abortar("Cliente não encontrado no projeto alvo.", `contratante ${contratante} em ${refDoBanco}`);

let contrato = "";
let usuario = "";
const unidadePorPropriedade = new Map<string, string>();
if (comando === "lancamentos") {
  if (classificacao.problemas.length) abortar(`${classificacao.problemas.length} linha(s) sem destino. Nada foi gravado.`, "Veja a lista acima.");
  if (!contaFechada) abortar("A conta não fecha: Portal + linhas de fora ≠ totais limpos da planilha. Nada foi gravado.");
  if (Math.round(Number(args.conferido) * 100) !== resultadoDoPortal) {
    abortar(
      "--conferido não é o resultado que entra no Portal.",
      `Resultado no Portal: ${(resultadoDoPortal / 100).toFixed(2)} · --conferido: ${args.conferido ?? "(vazio)"}\nRode a simulação, confira os totais e passe o resultado do Portal que ela mostrou.`,
    );
  }
  contrato = uuid("contrato");
  usuario = uuid("usuario");
  const [ct] = consultar(`select numero from contratos where id = ${q(contrato)} and contratante_id = ${q(contratante)}`);
  if (!ct) abortar("O contrato não existe no alvo ou não é deste cliente.");
  const [us] = consultar(`select nome from usuarios where id = ${q(usuario)} and tipo = 'interno'`);
  if (!us) abortar("--usuario tem de ser um usuário interno do alvo (fica como quem lançou).");
  const propriedades = [...new Set(classificacao.movimentos.map((m) => m.propriedade).filter(Boolean))];
  for (const prop of propriedades) {
    const id = uuid(`propriedade-${prop}`);
    const [u] = consultar(`select u.nome from unidades u join contrato_unidades cu on cu.unidade_id = u.id
                            where u.id = ${q(id)} and cu.contrato_id = ${q(contrato)}`);
    if (!u) abortar(`A propriedade ${prop} (${id}) não é uma unidade do contrato.`);
    unidadePorPropriedade.set(prop, id);
    process.stdout.write(`  ${prop} → ${u.nome}\n`);
  }
  process.stdout.write(`${FORTE}Gravando em ${refDoBanco}: cliente “${cliente.nome}”, contrato ${ct.numero}, lançado por ${us.nome}.${FIM}\n`);
} else {
  process.stdout.write(`${FORTE}Gravando em ${refDoBanco}: cliente “${cliente.nome}”.${FIM}\n`);
}

// Um bloco só: o `supabase db query` não aceita vários comandos, e o bloco
// `do` é atômico — falhou no meio, nada fica.
const sql: string[] = [];
const orgDoCliente = `(select org_id from contratantes where id = ${q(contratante)})`;
const rubrica = (chave: string) => `(select id from rubricas where contratante_id = ${q(contratante)} and chave = ${q(chave)})`;

for (const conta of plano.contas) {
  sql.push(`insert into rubricas (org_id, contratante_id, chave, nome, natureza)
    values (${orgDoCliente}, ${q(contratante)}, ${q(conta.chave)}, ${q(conta.nome)}, ${q(conta.natureza)})
    on conflict on constraint rubricas_chave_unica do update set nome = excluded.nome, natureza = excluded.natureza;`);
  for (const sub of conta.subcontas) {
    sql.push(`insert into rubricas (org_id, contratante_id, chave, nome, pai_id)
      values (${orgDoCliente}, ${q(contratante)}, ${q(sub.chave)}, ${q(sub.nome)}, ${rubrica(conta.chave)})
      on conflict on constraint rubricas_chave_unica do update set nome = excluded.nome, pai_id = excluded.pai_id;`);
  }
}
for (const nome of fornecedores) {
  sql.push(`insert into fornecedores (org_id, contratante_id, nome) values (${orgDoCliente}, ${q(contratante)}, ${q(nome)})
    on conflict (contratante_id, lower(trim(nome))) do nothing;`);
}

if (comando === "lancamentos") {
  const fornecedor = (nome: string) =>
    nome ? `(select id from fornecedores where contratante_id = ${q(contratante)} and lower(trim(nome)) = lower(trim(${q(texto(nome))})))` : "null";
  const conta = (nome: string) =>
    nome ? `(select id from contas_bancarias where contratante_id = ${q(contratante)} and lower(trim(nome)) = lower(trim(${q(texto(nome))})))` : "null";

  for (const nome of contasBancarias) {
    sql.push(`insert into contas_bancarias (org_id, contratante_id, nome) values (${orgDoCliente}, ${q(contratante)}, ${q(nome)})
      on conflict (contratante_id, lower(trim(nome))) do nothing;`);
  }
  for (const s of saldos) {
    sql.push(`insert into saldos_de_abertura (org_id, conta_bancaria_id, competencia, saldo)
      values (${orgDoCliente}, ${conta(s.conta)}, ${q(s.competencia)}, ${s.valor.toFixed(2)})
      on conflict on constraint saldos_de_abertura_um_por_mes do update set saldo = excluded.saldo;`);
  }

  const todasAsChaves = chavesDeImportacao(lancamentos);
  const chaves = new Map<LancamentoLido, string>(lancamentos.map((l, i) => [l, todasAsChaves[i]]));
  const formaNaoLida = new Set(classificacao.formasNaoReconhecidas.map((f) => f.lancamento));
  const descricao = (l: LancamentoLido) => {
    const base = l.referente || l.fornecedor || l.subconta || "Lançamento importado";
    return formaNaoLida.has(l) ? `${base} · ${l.forma}` : base;
  };
  const colunas = `org_id, contrato_id, unidade_id, rubrica_id, descricao, valor, competencia, data, criado_por,
                   origem, importacao_chave, tipo, fornecedor_id, conta_bancaria_id, conta_destino_id, forma_pagamento, cheque_numero`;
  const comuns = `${orgDoCliente}, ${q(contrato)}`;

  for (const m of classificacao.movimentos) {
    const l = m.lancamento;
    const unidade = m.propriedade ? q(unidadePorPropriedade.get(m.propriedade)!) : "null";
    sql.push(`insert into lancamentos_conecta (${colunas}) values (
      ${comuns}, ${unidade}, ${rubrica(m.chaveDaSubconta)}, ${q(descricao(l))}, ${m.valor.toFixed(2)},
      ${q(`${l.data.slice(0, 7)}-01`)}, ${q(l.data)}, ${q(usuario)},
      'importacao', ${q(chaves.get(l)!)}, 'movimento', ${fornecedor(l.fornecedor)}, ${conta(l.caixa)}, null,
      ${m.forma ? q(m.forma.forma) : "null"}, ${m.forma?.chequeNumero ? q(m.forma.chequeNumero) : "null"})
      on conflict (contrato_id, importacao_chave) where importacao_chave is not null do nothing;`);
  }
  for (const t of classificacao.transferencias) {
    const l = t.lancamento;
    const forma = l.forma ? formaDaPlanilha(l.forma) : null;
    sql.push(`insert into lancamentos_conecta (${colunas}) values (
      ${comuns}, null, null, ${q(descricao(l))}, ${t.valor.toFixed(2)},
      ${q(`${l.data.slice(0, 7)}-01`)}, ${q(l.data)}, ${q(usuario)},
      'importacao', ${q(chaves.get(l)!)}, 'transferencia', ${fornecedor(l.fornecedor)},
      ${t.sentido === "saida" ? conta(l.caixa) : "null"}, ${t.sentido === "entrada" ? conta(l.caixa) : "null"},
      ${forma ? q(forma.forma) : "null"}, ${forma?.chequeNumero ? q(forma.chequeNumero) : "null"})
      on conflict (contrato_id, importacao_chave) where importacao_chave is not null do nothing;`);
  }
  sql.push(`insert into auditoria (org_id, usuario_id, acao, entidade, detalhes)
    values (${orgDoCliente}, ${q(usuario)}, 'importar', 'lancamentos_conecta', jsonb_build_object(
      'origem', 'planilha', 'contratante_id', ${q(contratante)}, 'contrato_id', ${q(contrato)},
      'movimentos', ${classificacao.movimentos.length}, 'transferencias', ${classificacao.transferencias.length},
      'de_fora_sem_conta', ${classificacao.semConta.length}, 'saldos', ${saldos.length}));`);
}
if (ensaio) {
  // Conta dentro do bloco e desfaz com um raise de propósito: o texto do erro traz a contagem.
  sql.push(`raise exception 'ensaio-ok %', (select json_build_object(
      'rubricas', (select count(*) from rubricas where contratante_id = ${q(contratante)}),
      'fornecedores', (select count(*) from fornecedores where contratante_id = ${q(contratante)}),
      'contas', (select count(*) from contas_bancarias where contratante_id = ${q(contratante)}),
      'saldos', (select count(*) from saldos_de_abertura s join contas_bancarias c on c.id = s.conta_bancaria_id where c.contratante_id = ${q(contratante)}),
      'lancamentos', (select count(*) from lancamentos_conecta where origem = 'importacao' and contrato_id ${contrato ? `= ${q(contrato)}` : "is null"}))::text);`);
}
const etiqueta = `importacao_${crypto.randomUUID().replace(/-/g, "")}`;
const bloco = `do $${etiqueta}$\nbegin\n${sql.join("\n")}\nend\n$${etiqueta}$;`;

const pasta = mkdtempSync(path.join(tmpdir(), "livro-caixa-"));
const arquivo = path.join(pasta, `${comando}.sql`);
writeFileSync(arquivo, bloco, { mode: 0o600 });
const r = spawnSync(SUPABASE, ["db", "query", "--db-url", banco, "-f", arquivo], { encoding: "utf8" });
rmSync(pasta, { recursive: true, force: true }); // o SQL tem nomes e valores do cliente
if (ensaio) {
  const contagem = `${r.stdout}${r.stderr}`.match(/ensaio-ok (\{.*?\})/)?.[1];
  if (!contagem) abortar("O ensaio falhou antes do fim — o SQL tem erro.", `${r.stderr}\n${r.stdout}`);
  process.stdout.write(`\n${VERDE}${FORTE}Ensaio ok: o SQL inteiro rodou e foi desfeito.${FIM} Dentro da transação: ${contagem.replace(/\\"/g, '"')}\n\n`);
  process.exit(0);
}
if (r.status !== 0) abortar("A gravação falhou — a transação foi desfeita, nada ficou pela metade.", `${r.stderr}\n${r.stdout}`);

const [noBanco] = consultar(`
  select (select count(*) from rubricas where contratante_id = ${q(contratante)} and pai_id is null) as contas,
         (select count(*) from rubricas where contratante_id = ${q(contratante)} and pai_id is not null) as subcontas,
         (select count(*) from fornecedores where contratante_id = ${q(contratante)}) as fornecedores
         ${
           comando === "lancamentos"
             ? `, (select count(*) from lancamentos_conecta where contrato_id = ${q(contrato)} and origem = 'importacao') as lancamentos,
                (select coalesce(sum(l.valor), 0) from lancamentos_conecta l join rubricas r on r.id = l.rubrica_id
                  where l.contrato_id = ${q(contrato)} and l.origem = 'importacao' and l.tipo = 'movimento' and r.natureza = 'receita') as entradas,
                (select coalesce(sum(l.valor), 0) from lancamentos_conecta l join rubricas r on r.id = l.rubrica_id
                  where l.contrato_id = ${q(contrato)} and l.origem = 'importacao' and l.tipo = 'movimento' and r.natureza = 'despesa') as saidas`
             : ""
         }`);
process.stdout.write(`\n${VERDE}${FORTE}Gravado.${FIM} No banco agora: ${JSON.stringify(noBanco)}\n\n`);
