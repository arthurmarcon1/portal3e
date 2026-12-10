#!/usr/bin/env node
/**
 * Importa o livro caixa de uma fazenda em planilha (roadmap Bica).
 *
 *   node scripts/importar-livro-caixa.mts plano --planilha="<caminho>.xlsx"
 *   node scripts/importar-livro-caixa.mts plano --planilha="…" --contratante=<uuid> --projeto=<ref> --gravar
 *
 * `plano`: o plano de contas UNIFICADO (sem a duplicação por propriedade) e
 * os fornecedores distintos do livro caixa (abas Jan..Dez).
 *
 * **Sem `--gravar`, só simula**: lê a planilha e imprime o relatório — nada
 * sai da máquina. É o modo padrão de propósito.
 *
 * Guardas da gravação, todas antes de tocar em qualquer coisa:
 *
 * 1. **A planilha não entra no git**: caminho por parâmetro, e o script recusa
 *    planilha dentro do repositório que o git não ignore.
 * 2. **Alvo só por `PROD_DB`** (a URL do Session pooler, docs/08), nunca pelo
 *    link do repositório nem por `.env.local`.
 * 3. **Confirmação do projeto**: o ref de `PROD_DB` tem de ser o `--projeto`
 *    dado na linha de comando, e NÃO pode ser o `SUPABASE_PROJECT_REF` de
 *    `.env.local` — esse é o dev, que serve a demonstração pública. Dado real
 *    de cliente não cai lá (roadmap Bica, "Regras").
 * 4. **O cliente tem de existir** no alvo (`--contratante`), e o script mostra
 *    o nome dele antes de gravar.
 * 5. **Idempotente**: roda de novo sem duplicar (`on conflict`), numa
 *    transação só.
 *
 * Lógica de leitura (pura, testada): src/features/importacao-livro-caixa/.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import ExcelJS from "exceljs";

import {
  fornecedoresDistintos,
  lerAbaMensal,
  texto,
  unificarPlano,
  type Celula,
  type LancamentoLido,
} from "../src/features/importacao-livro-caixa/livro-caixa.ts";

const VERMELHO = "\x1b[31m";
const AMARELO = "\x1b[33m";
const FORTE = "\x1b[1m";
const FIM = "\x1b[0m";

function abortar(mensagem: string, detalhe?: string): never {
  process.stderr.write(`\n${VERMELHO}${FORTE}  ${mensagem}${FIM}\n${detalhe ? `\n${detalhe}\n` : ""}\n`);
  process.exit(1);
}

// ---------------------------------------------------------------------
// Argumentos
// ---------------------------------------------------------------------
const [comando, ...resto] = process.argv.slice(2);
const args = Object.fromEntries(
  resto.map((a) => {
    const m = a.match(/^--([^=]+)(?:=(.*))?$/);
    if (!m) abortar(`Argumento não reconhecido: ${a}`);
    return [m[1], m[2] ?? "true"];
  }),
);

if (comando !== "plano") {
  abortar(
    "Diga o que importar.",
    'Uso: node scripts/importar-livro-caixa.mts plano --planilha="<caminho>.xlsx" [--contratante=<uuid> --projeto=<ref> --gravar]',
  );
}
const planilha = args.planilha;
if (!planilha || !existsSync(planilha)) abortar("Planilha não encontrada.", `--planilha=${planilha ?? "(vazio)"}`);

// Guarda 1: planilha dentro do repositório só se o git a ignorar.
const raiz = process.cwd();
const absoluto = path.resolve(planilha);
if (absoluto.startsWith(raiz + path.sep)) {
  const ignorada = spawnSync("git", ["check-ignore", "-q", absoluto]).status === 0;
  if (!ignorada) {
    abortar(
      "A planilha está dentro do repositório e o git não a ignora.",
      "Dado real de cliente não entra no git. Mova-a para fora (ex.: ~/Downloads) ou ignore o caminho.",
    );
  }
}

// ---------------------------------------------------------------------
// Leitura
// ---------------------------------------------------------------------
function valor(celula: ExcelJS.Cell): Celula {
  const v = celula.value as unknown;
  if (v === null || v === undefined) return null;
  if (v instanceof Date || typeof v !== "object") return v as Celula;
  const o = v as { result?: unknown; text?: string; richText?: { text: string }[]; error?: string };
  if (o.result !== undefined) return (o.result instanceof Date ? o.result : (o.result as Celula)) ?? null;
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

const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

const livro = new ExcelJS.Workbook();
await livro.xlsx.readFile(planilha);

const abaPlano = livro.getWorksheet("Plano de Contas");
if (!abaPlano) abortar('A planilha não tem a aba "Plano de Contas".');
const plano = unificarPlano(
  linhasDa(abaPlano, 2).map(([conta, subconta], i) => ({ linha: i + 1, conta, subconta })),
);

const lancamentos: (LancamentoLido & { aba: string })[] = [];
for (const mes of MESES) {
  const aba = livro.getWorksheet(mes);
  if (!aba) continue;
  const lida = lerAbaMensal(linhasDa(aba, 9));
  lancamentos.push(...lida.lancamentos.map((l) => ({ ...l, aba: mes })));
}
const fornecedores = fornecedoresDistintos(lancamentos);

// ---------------------------------------------------------------------
// Relatório (vai para o terminal de quem roda; não para arquivo nem git)
// ---------------------------------------------------------------------
const despesas = plano.contas.filter((c) => c.natureza === "despesa");
const receitas = plano.contas.filter((c) => c.natureza === "receita");
const subcontas = plano.contas.reduce((n, c) => n + c.subcontas.length, 0);

const saida: string[] = [];
const p = (linha = "") => saida.push(linha);
p(`${FORTE}Plano de contas${FIM}`);
p(`  na planilha: ${plano.contasNaPlanilha} contas`);
p(`  unificado:   ${plano.contas.length} contas (${despesas.length} de despesa, ${receitas.length} de receita), ${subcontas} subcontas`);
p();
p(`${FORTE}Contas que só existem numa propriedade${FIM} (${plano.contasDeUmLado.length})`);
for (const c of plano.contasDeUmLado) p(`  - ${c.conta} (${c.natureza}) — só ${c.lado}`);
p();
p(`${FORTE}Subcontas que só existem de um lado${FIM} (${plano.subcontasDeUmLado.length}) — conferir`);
let contaAnterior = "";
for (const s of plano.subcontasDeUmLado) {
  if (s.conta !== contaAnterior) p(`  ${s.conta}`);
  contaAnterior = s.conta;
  p(`    - ${s.subconta} — só ${s.lado}`);
}
p();
p(`${FORTE}Fora do plano${FIM} (conta sem propriedade no nome)`);
for (const d of plano.descartadas) p(`  - ${d.conta}: ${d.subcontas.join("; ") || "sem subcontas"}`);
if (plano.ilegiveis.length) {
  p();
  p(`${AMARELO}${FORTE}Linhas do plano que não se leram${FIM} (${plano.ilegiveis.length})`);
  for (const l of plano.ilegiveis) p(`  - linha ${l.linha}: ${l.conta} | ${l.subconta}`);
}
p();
p(`${FORTE}Fornecedores${FIM}: ${fornecedores.length} distintos em ${lancamentos.length} lançamentos (${[...new Set(lancamentos.map((l) => l.aba))].join(", ")})`);
process.stdout.write(`\n${saida.join("\n")}\n\n`);

if (args.gravar !== "true") {
  process.stdout.write(`${AMARELO}Simulação: nada foi gravado.${FIM} Para gravar: --contratante=<uuid> --projeto=<ref> --gravar\n\n`);
  process.exit(0);
}

// ---------------------------------------------------------------------
// Gravação — guardas 2 a 4
// ---------------------------------------------------------------------
const banco = process.env.PROD_DB;
if (!banco) abortar("PROD_DB vazia.", "Exporte a URL do Session pooler do projeto alvo (docs/08, “Variáveis deste guia”).");
const refDoBanco = banco.match(/postgres\.([a-z0-9]{20})[:@]/)?.[1] ?? banco.match(/db\.([a-z0-9]{20})\.supabase/)?.[1];
if (!refDoBanco) abortar("Não reconheci o projeto em PROD_DB.", "Esperado: postgresql://postgres.<ref>:<senha>@…pooler.supabase.com:5432/postgres");
if (args.projeto !== refDoBanco) {
  abortar("O projeto de PROD_DB não é o --projeto confirmado.", `PROD_DB: ${refDoBanco} · --projeto: ${args.projeto ?? "(vazio)"}`);
}
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
if (process.env.SUPABASE_PROJECT_REF && refDoBanco === process.env.SUPABASE_PROJECT_REF) {
  abortar(
    "PROD_DB aponta para o projeto dev de .env.local — ele serve a demonstração pública.",
    "Dado real de cliente não entra nele. Confira o projeto.",
  );
}
const contratante = args.contratante;
if (!contratante || !/^[0-9a-f-]{36}$/.test(contratante)) abortar("--contratante=<uuid do cliente no projeto alvo> é obrigatório.");

function consultar(sql: string): Record<string, unknown>[] {
  const r = spawnSync("npx", ["supabase", "db", "query", "--db-url", banco!, sql], { encoding: "utf8" });
  if (r.status !== 0) abortar("Consulta ao banco falhou.", r.stderr);
  const inicio = r.stdout.indexOf("{");
  const fim = r.stdout.lastIndexOf("}");
  return (JSON.parse(r.stdout.slice(inicio, fim + 1)).rows ?? []) as Record<string, unknown>[];
}

const q = (t: string) => `'${t.replace(/'/g, "''")}'`;

const [cliente] = consultar(`select id, org_id, nome from contratantes where id = ${q(contratante)}`);
if (!cliente) abortar("Cliente não encontrado no projeto alvo.", `contratante ${contratante} em ${refDoBanco}`);
process.stdout.write(`${FORTE}Gravando em ${refDoBanco}, cliente “${cliente.nome}”.${FIM}\n`);

const sql: string[] = ["begin;"];
const doCliente = `(select org_id from contratantes where id = ${q(contratante)})`;
for (const conta of plano.contas) {
  sql.push(
    `insert into rubricas (org_id, contratante_id, chave, nome, natureza)
     values (${doCliente}, ${q(contratante)}, ${q(conta.chave)}, ${q(conta.nome)}, ${q(conta.natureza)})
     on conflict on constraint rubricas_chave_unica do update set nome = excluded.nome, natureza = excluded.natureza;`,
  );
  for (const sub of conta.subcontas) {
    sql.push(
      `insert into rubricas (org_id, contratante_id, chave, nome, pai_id)
       values (${doCliente}, ${q(contratante)}, ${q(sub.chave)}, ${q(sub.nome)},
               (select id from rubricas where contratante_id = ${q(contratante)} and chave = ${q(conta.chave)}))
       on conflict on constraint rubricas_chave_unica do update set nome = excluded.nome, pai_id = excluded.pai_id;`,
    );
  }
}
for (const nome of fornecedores) {
  sql.push(
    `insert into fornecedores (org_id, contratante_id, nome) values (${doCliente}, ${q(contratante)}, ${q(texto(nome))})
     on conflict (contratante_id, lower(trim(nome))) do nothing;`,
  );
}
sql.push("commit;");

const pasta = mkdtempSync(path.join(tmpdir(), "livro-caixa-"));
const arquivo = path.join(pasta, "plano.sql");
writeFileSync(arquivo, sql.join("\n"), { mode: 0o600 });
const r = spawnSync("npx", ["supabase", "db", "query", "--db-url", banco, "-f", arquivo], { encoding: "utf8" });
if (r.status !== 0) abortar("A gravação falhou — a transação foi desfeita, nada ficou pela metade.", r.stderr);

const [conferencia] = consultar(`
  select (select count(*) from rubricas where contratante_id = ${q(contratante)} and pai_id is null) as contas,
         (select count(*) from rubricas where contratante_id = ${q(contratante)} and pai_id is not null) as subcontas,
         (select count(*) from fornecedores where contratante_id = ${q(contratante)}) as fornecedores`);
process.stdout.write(
  `\n${FORTE}No banco agora${FIM}: ${conferencia.contas} contas, ${conferencia.subcontas} subcontas, ${conferencia.fornecedores} fornecedores do cliente.\n` +
    `Esperado: ${plano.contas.length} contas, ${subcontas} subcontas, ${fornecedores.length} fornecedores.\n\n`,
);
