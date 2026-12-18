import "server-only";

import ExcelJS from "exceljs";
import Papa from "papaparse";

/**
 * Leitura de planilha: XLSX ou CSV, sempre para a mesma matriz de texto.
 *
 * Quem entende de colunas é o módulo de importação; aqui o trabalho é só
 * transformar bytes em linhas de string, resolvendo as três armadilhas que
 * planilha brasileira sempre traz:
 *
 * 1. **Zero à esquerda comido pelo Excel.** Célula numérica devolve `1000791998`
 *    onde a pessoa digitou `01000791998`. Números viram texto aqui, e o
 *    preenchimento do zero fica na validação do CPF, que é quem sabe o
 *    tamanho esperado.
 * 2. **Data como objeto `Date`.** Célula formatada como data não chega como
 *    texto; normalizamos para ISO (yyyy-mm-dd) já aqui.
 * 3. **CSV do Excel-BR.** Separador `;`, e não `,`. O Papa detecta sozinho.
 *
 * O `xlsx` do npm (SheetJS 0.18.5) foi descartado de propósito: tem prototype
 * pollution sem correção publicada no registro (CVE-2023-30533) e o gatilho é
 * justamente ler arquivo enviado por terceiro, que é o caso desta tela.
 */

export type MatrizPlanilha = string[][];

/** Limite de linhas, para uma planilha errada não virar consumo de memória. */
export const MAX_LINHAS = 5000;

export class ErroDePlanilha extends Error {}

function textoDaCelula(valor: unknown): string {
  if (valor === null || valor === undefined) return "";

  if (valor instanceof Date) {
    // exceljs entrega data em UTC; a fatia ISO é a data que a pessoa digitou.
    return valor.toISOString().slice(0, 10);
  }

  if (typeof valor === "object") {
    // Célula com fórmula ou rich text: o que interessa é o resultado visível.
    const objeto = valor as { result?: unknown; richText?: { text: string }[]; text?: string };
    if (objeto.richText) return objeto.richText.map((p) => p.text).join("");
    if (objeto.result !== undefined) return textoDaCelula(objeto.result);
    if (objeto.text !== undefined) return String(objeto.text);
    return "";
  }

  return String(valor).trim();
}

async function lerXlsx(bytes: ArrayBuffer): Promise<MatrizPlanilha> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);

  const aba = workbook.worksheets[0];
  if (!aba) throw new ErroDePlanilha("A planilha não tem nenhuma aba com dados.");

  const linhas: MatrizPlanilha = [];
  aba.eachRow({ includeEmpty: false }, (linha) => {
    if (linhas.length >= MAX_LINHAS) return;
    // `values` do exceljs é 1-based: a posição 0 vem sempre vazia.
    const valores = Array.isArray(linha.values) ? linha.values.slice(1) : [];
    linhas.push(valores.map(textoDaCelula));
  });

  return linhas;
}

/**
 * Decodifica o CSV tentando UTF-8 e caindo para windows-1252.
 *
 * "José" salvo pelo Excel-BR em ANSI vira "Jos�" quando lido como UTF-8.
 * O caractere de substituição é o sinal de que a aposta errada foi feita.
 */
function decodificar(bytes: ArrayBuffer): string {
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  if (!utf8.includes("�")) return utf8;
  return new TextDecoder("windows-1252").decode(bytes);
}

function lerCsv(bytes: ArrayBuffer): MatrizPlanilha {
  const texto = decodificar(bytes);

  const resultado = Papa.parse<string[]>(texto, {
    skipEmptyLines: "greedy",
    // Sem `header`: o mapeamento de colunas é do módulo de importação, que
    // aceita sinônimos e acentuação.
  });

  return resultado.data
    .slice(0, MAX_LINHAS)
    .map((linha) => linha.map((celula) => (celula ?? "").trim()));
}

/** Extensões aceitas na tela de importação. */
export const EXTENSOES = [".xlsx", ".csv"] as const;

export async function lerPlanilha(arquivo: File): Promise<MatrizPlanilha> {
  const nome = arquivo.name.toLowerCase();
  const bytes = await arquivo.arrayBuffer();

  if (nome.endsWith(".csv")) return lerCsv(bytes);

  if (nome.endsWith(".xlsx")) {
    try {
      return await lerXlsx(bytes);
    } catch (erro) {
      if (erro instanceof ErroDePlanilha) throw erro;
      console.error("[planilha] falha ao ler xlsx", erro);
      throw new ErroDePlanilha(
        "Não foi possível ler este arquivo .xlsx. Confira se ele abre no Excel e tente de novo.",
      );
    }
  }

  // .xls antigo é formato binário diferente e não é aceito — dizer isso é
  // mais útil do que falhar na leitura.
  throw new ErroDePlanilha(
    "Formato não aceito. Envie um arquivo .xlsx ou .csv — no Excel, use Salvar como e escolha um dos dois.",
  );
}

/** Uma aba da planilha, com o nome que a pessoa deu a ela. */
export type AbaPlanilha = { nome: string; linhas: MatrizPlanilha };

/** Assinatura do .xls antigo (contêiner OLE/CFB): D0 CF 11 E0. */
function ehXlsAntigo(bytes: ArrayBuffer): boolean {
  const b = new Uint8Array(bytes.slice(0, 4));
  return b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
}

/**
 * Todas as abas de um .xlsx, na ordem do arquivo.
 *
 * A planilha de custos da licitação tem uma aba por cargo e uma de resumo —
 * a leitura de pessoas (uma aba só) não serve. Mesmas regras de célula que
 * `lerPlanilha`: tudo vira texto, fórmula vira o resultado. Células vazias
 * no meio da linha viram "" (a posição da coluna importa para quem lê).
 */
export async function lerAbasXlsx(arquivo: File): Promise<AbaPlanilha[]> {
  const bytes = await arquivo.arrayBuffer();

  if (ehXlsAntigo(bytes) || arquivo.name.toLowerCase().endsWith(".xls")) {
    throw new ErroDePlanilha(
      "Este arquivo é .xls (Excel 97-2003), que o Portal não lê. Abra no Excel ou no WPS, use Salvar como e escolha .xlsx.",
    );
  }
  if (!arquivo.name.toLowerCase().endsWith(".xlsx")) {
    throw new ErroDePlanilha("Envie a planilha de custos em .xlsx.");
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes);
  } catch (erro) {
    console.error("[planilha] falha ao ler xlsx de várias abas", erro);
    throw new ErroDePlanilha(
      "Não foi possível ler este arquivo .xlsx. Confira se ele abre no Excel e tente de novo.",
    );
  }

  const abas: AbaPlanilha[] = [];
  for (const aba of workbook.worksheets) {
    const linhas: MatrizPlanilha = [];
    aba.eachRow({ includeEmpty: false }, (linha) => {
      if (linhas.length >= MAX_LINHAS) return;
      const valores = Array.isArray(linha.values) ? linha.values.slice(1) : [];
      // `Array.from` preenche os buracos do array esparso do exceljs.
      linhas.push(Array.from(valores, textoDaCelula));
    });
    abas.push({ nome: aba.name.trim(), linhas });
  }
  if (!abas.length) throw new ErroDePlanilha("A planilha não tem nenhuma aba com dados.");
  return abas;
}

/** Monta o modelo de planilha que a tela oferece para download. */
export async function gerarModeloXlsx(
  cabecalho: readonly string[],
  exemplo: readonly string[],
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const aba = workbook.addWorksheet("Pessoas");

  aba.addRow([...cabecalho]);
  aba.addRow([...exemplo]);

  aba.getRow(1).font = { bold: true };
  aba.columns = cabecalho.map((titulo) => ({ width: Math.max(14, titulo.length + 4) }));

  // Texto em tudo: é o que impede o Excel de comer o zero à esquerda do CPF
  // e da matrícula quando a pessoa preencher o modelo.
  for (const coluna of aba.columns) coluna.numFmt = "@";

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

// ---------------------------------------------------------------------
// Livro caixa (0052): todas as abas, com o tipo da célula
// ---------------------------------------------------------------------

/** Célula com o tipo preservado: número continua número; data vira `YYYY-MM-DD`. */
export type CelulaTipada = string | number | boolean | null;
export type AbaTipada = { nome: string; linhas: CelulaTipada[][] };

/** Limites do livro caixa: um ano inteiro em abas mensais cabe com folga. */
export const MAX_LINHAS_POR_ABA = 10_000;
export const MAX_COLUNAS = 40;
export const EXTENSOES_LIVRO_CAIXA = [".xlsx", ".csv"] as const;

function celulaTipada(valor: unknown): CelulaTipada {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  if (typeof valor === "boolean") return valor;
  if (typeof valor === "object") {
    const o = valor as { result?: unknown; richText?: { text: string }[]; text?: unknown; error?: unknown };
    if (o.richText) return o.richText.map((p) => p.text).join("").trim() || null;
    if (o.error !== undefined) return null;
    if (o.result !== undefined) return celulaTipada(o.result);
    if (o.text !== undefined) return celulaTipada(o.text);
    return null;
  }
  const t = String(valor).trim();
  return t === "" ? null : t;
}

/**
 * Todas as abas, cada linha na posição dela (linha vazia continua lá): o
 * relatório da importação diz "Jan, linha 12" e tem de ser a linha 12 do Excel.
 * CSV vira uma aba só, com o nome do arquivo.
 */
export async function lerAbasTipadas(arquivo: File): Promise<AbaTipada[]> {
  const nome = arquivo.name.toLowerCase();
  const bytes = await arquivo.arrayBuffer();

  if (ehXlsAntigo(bytes) || nome.endsWith(".xls")) {
    throw new ErroDePlanilha(
      "Este arquivo é .xls (Excel 97-2003), que o Portal ainda não lê. Abra no Excel, use Salvar como e escolha .xlsx (ou .csv).",
    );
  }

  if (nome.endsWith(".csv")) {
    const linhas = Papa.parse<string[]>(decodificar(bytes), { skipEmptyLines: false })
      .data.slice(0, MAX_LINHAS_POR_ABA)
      .map((l) => l.slice(0, MAX_COLUNAS).map((c) => celulaTipada(c)));
    return [{ nome: arquivo.name.replace(/\.csv$/i, ""), linhas }];
  }

  if (!nome.endsWith(".xlsx")) {
    throw new ErroDePlanilha("Formato não aceito. Envie a planilha em .xlsx ou .csv.");
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes);
  } catch (erro) {
    console.error("[planilha] falha ao ler o livro caixa", erro);
    throw new ErroDePlanilha("Não foi possível ler este arquivo .xlsx. Confira se ele abre no Excel e tente de novo.");
  }

  const abas: AbaTipada[] = [];
  for (const aba of workbook.worksheets) {
    const linhas: CelulaTipada[][] = [];
    const total = Math.min(aba.rowCount, MAX_LINHAS_POR_ABA);
    const colunas = Math.min(aba.columnCount, MAX_COLUNAS);
    for (let i = 1; i <= total; i++) {
      const linha = aba.getRow(i);
      const celulas: CelulaTipada[] = [];
      for (let c = 1; c <= colunas; c++) celulas.push(celulaTipada(linha.getCell(c).value));
      while (celulas.length && celulas[celulas.length - 1] === null) celulas.pop();
      linhas.push(celulas);
    }
    abas.push({ nome: aba.name.trim(), linhas });
  }
  if (!abas.length) throw new ErroDePlanilha("A planilha não tem nenhuma aba.");
  return abas;
}
