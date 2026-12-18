/**
 * Importação de lançamentos pela tela (/admin/importacao, 0052): a planilha
 * de qualquer cliente, com o MAPEAMENTO coluna → campo escolhido na tela.
 *
 * O script de linha de comando (scripts/importar-livro-caixa.mts) lê o
 * formato fixo da Bica e continua como está. Daqui ele empresta o que tem de
 * dar o MESMO resultado nos dois caminhos — a chave de idempotência, a
 * anonimização da mão de obra, a forma de pagamento —: reimportar pela tela
 * uma planilha que entrou pelo script não duplica nada.
 *
 * Puro: roda no Vitest, no servidor (Server Action) e no navegador (rótulos e
 * adivinhação do mapeamento). Nada aqui grava; o que não se lê volta numa
 * lista com o motivo.
 */

import {
  anonimizarMaoDeObra,
  chavesDeImportacao,
  comparavel,
  ehTransferencia,
  formaDaPlanilha,
  texto,
  type LancamentoLido,
  type Natureza,
} from "./livro-caixa";

/** Célula como sai do leitor do servidor: data já em `YYYY-MM-DD`. */
export type CelulaBruta = string | number | boolean | null;
export type AbaBruta = { nome: string; linhas: CelulaBruta[][] };

// ---------------------------------------------------------------------
// Campos do Portal e a adivinhação pelo cabeçalho
// ---------------------------------------------------------------------

export const CAMPOS = [
  "data",
  "fornecedor",
  "descricao",
  "conta",
  "subconta",
  "banco",
  "forma",
  "entrada",
  "saida",
  "valor",
  "propriedade",
] as const;
export type Campo = (typeof CAMPOS)[number];

export const ROTULOS_DOS_CAMPOS: Record<Campo, string> = {
  data: "Data",
  fornecedor: "Fornecedor",
  descricao: "Descrição",
  conta: "Conta",
  subconta: "Subconta",
  banco: "Banco / caixa",
  forma: "Forma de pagamento",
  entrada: "Entrada",
  saida: "Saída",
  valor: "Valor (com sinal)",
  propriedade: "Propriedade",
};

/** Nomes de cabeçalho conhecidos, já em `comparavel()`. O primeiro de cada lista é o do modelo. */
const SINONIMOS: Record<Campo, string[]> = {
  data: ["data", "dt", "data do movimento", "data do lancamento", "data pagamento", "dia"],
  fornecedor: ["fornecedor cliente", "fornecedor", "cliente", "favorecido", "credor", "beneficiario", "pagador", "nome"],
  descricao: ["referente a", "referente", "descricao", "historico", "observacao", "observacoes", "detalhe", "complemento"],
  conta: ["conta", "plano de contas", "categoria", "conta contabil", "rubrica", "grupo"],
  subconta: ["sub conta", "subconta", "subcategoria", "sub categoria", "subgrupo", "sub grupo"],
  banco: ["caixa", "banco caixa", "banco", "conta bancaria", "conta corrente", "origem"],
  forma: ["cheque", "n cheque nf", "n cheque", "forma de pagamento", "forma pagamento", "meio de pagamento", "forma"],
  entrada: ["entrada", "entradas", "credito", "creditos", "recebimento", "recebimentos"],
  saida: ["saida", "saidas", "debito", "debitos", "pagamentos"],
  valor: ["valor", "valor r", "montante", "total", "valor total"],
  propriedade: ["propriedade", "unidade", "fazenda", "filial", "centro de custo", "local"],
};

function pontuacao(nome: string, campo: Campo): number {
  const n = comparavel(nome);
  if (!n) return 0;
  let melhor = 0;
  for (const s of SINONIMOS[campo]) {
    if (n === s) return 3;
    if (n.startsWith(`${s} `)) melhor = Math.max(melhor, 2);
    else if (` ${n} `.includes(` ${s} `)) melhor = Math.max(melhor, 1);
  }
  return melhor;
}

export type ColunaDoCabecalho = { indice: number; nome: string; chave: string };
export type Cabecalho = { linha: number; colunas: ColunaDoCabecalho[] };

/**
 * A linha do cabeçalho: a que mais casa com campos conhecidos (pelo menos
 * três), entre as 40 primeiras. No modelo, a linha 1 (dos saldos: DATA,
 * REFERENTE A, BANCO/CAIXA, VALOR) também casa — mas a 7 casa mais.
 * `linha` é o índice (0 = primeira linha da aba).
 */
export function acharCabecalho(linhas: readonly CelulaBruta[][]): Cabecalho | null {
  let melhor: { linha: number; pontos: number } | null = null;
  for (let i = 0; i < Math.min(linhas.length, 40); i++) {
    const campos = new Set<Campo>();
    for (const c of linhas[i] ?? []) {
      if (typeof c !== "string") continue;
      for (const campo of CAMPOS) if (pontuacao(c, campo) >= 2) campos.add(campo);
    }
    if (campos.size >= 3 && (!melhor || campos.size > melhor.pontos)) melhor = { linha: i, pontos: campos.size };
  }
  if (!melhor) return null;
  const colunas: ColunaDoCabecalho[] = [];
  (linhas[melhor.linha] ?? []).forEach((c, indice) => {
    const nome = texto(typeof c === "boolean" ? String(c) : c);
    if (nome) colunas.push({ indice, nome, chave: comparavel(nome) });
  });
  return { linha: melhor.linha, colunas };
}

/**
 * Para cada campo, a coluna de cabeçalho mais parecida — cada coluna serve
 * um campo só. Nunca adivinha "valor" e "entrada/saída" ao mesmo tempo: com
 * as duas colunas, vale o formato de duas colunas.
 */
export function adivinharColunas(colunas: readonly Pick<ColunaDoCabecalho, "nome" | "chave">[]): Partial<Record<Campo, string>> {
  const pares: { campo: Campo; chave: string; pontos: number }[] = [];
  for (const col of colunas) for (const campo of CAMPOS) {
    const pontos = pontuacao(col.nome, campo);
    if (pontos > 0) pares.push({ campo, chave: col.chave, pontos });
  }
  pares.sort((a, b) => b.pontos - a.pontos || CAMPOS.indexOf(a.campo) - CAMPOS.indexOf(b.campo));
  const escolha: Partial<Record<Campo, string>> = {};
  const usadas = new Set<string>();
  for (const p of pares) {
    if (escolha[p.campo] || usadas.has(p.chave)) continue;
    escolha[p.campo] = p.chave;
    usadas.add(p.chave);
  }
  if (escolha.entrada && escolha.saida) delete escolha.valor;
  return escolha;
}

// ---------------------------------------------------------------------
// O mapeamento (o que se salva por cliente)
// ---------------------------------------------------------------------

export type FormatoDoValor = "duas_colunas" | "coluna_com_sinal";
export type ModoDaPropriedade = "sufixo" | "coluna" | "unica";

export type Mapeamento = {
  versao: 1;
  /** Abas que NÃO são de lançamento, em `comparavel()`. */
  abasIgnoradas: string[];
  /** Campo → chave (`comparavel`) do cabeçalho. Por nome, não por posição: coluna nova no meio não desmonta. */
  colunas: Partial<Record<Campo, string>>;
  valor: FormatoDoValor;
  /**
   * `sufixo`: a sigla no fim do nome da conta, entre parênteses ("1.Pessoal (JA)").
   * `coluna`: uma coluna própria. `unica`: o contrato tem uma propriedade só.
   */
  propriedade: ModoDaPropriedade;
  /** Sigla (`comparavel`) → id da unidade. No modo `unica`, a chave é "*". */
  unidades: Record<string, string>;
};

/** Abas que não são de lançamento por padrão: instruções, a aba-modelo e o plano. */
export function abaIgnoradaPorPadrao(nome: string): boolean {
  return /^(como preencher|instruc|leia|modelo|exemplo|plano)/.test(comparavel(nome));
}
export const ehAbaDoPlano = (nome: string) => /^plano/.test(comparavel(nome));

const SUFIXO = /^(.*?)\s*\(([^()]+)\)\s*$/;

/** Mapeamento sugerido para uma planilha: o salvo do cliente, completado pelo que se adivinha. */
export function sugerirMapeamento(
  abas: readonly { nome: string; cabecalho: Cabecalho | null; amostra: CelulaBruta[][] }[],
  unidades: readonly { id: string; nome: string }[],
  salvo?: Mapeamento | null,
): { mapeamento: Mapeamento; colunasPerdidas: string[] } {
  const colunas = colunasDasAbas(abas);
  const chaves = new Set(colunas.map((c) => c.chave));
  const adivinhado = adivinharColunas(colunas);
  const colunasPerdidas: string[] = [];
  const escolhidas: Partial<Record<Campo, string>> = {};
  for (const campo of CAMPOS) {
    const doSalvo = salvo?.colunas[campo];
    if (doSalvo && chaves.has(doSalvo)) escolhidas[campo] = doSalvo;
    else {
      if (doSalvo) colunasPerdidas.push(`${ROTULOS_DOS_CAMPOS[campo]} ("${doSalvo}")`);
      if (adivinhado[campo] && !Object.values(escolhidas).includes(adivinhado[campo])) escolhidas[campo] = adivinhado[campo];
    }
  }
  const valor: FormatoDoValor = salvo?.valor ?? (escolhidas.entrada && escolhidas.saida ? "duas_colunas" : escolhidas.valor ? "coluna_com_sinal" : "duas_colunas");

  let propriedade: ModoDaPropriedade = salvo?.propriedade ?? "unica";
  if (!salvo) {
    const contas = valoresDaColuna(abas, escolhidas.conta);
    if (contas.some((c) => SUFIXO.test(c))) propriedade = "sufixo";
    else if (escolhidas.propriedade) propriedade = "coluna";
  }
  const unidadesSalvas = Object.fromEntries(
    Object.entries(salvo?.unidades ?? {}).filter(([, id]) => unidades.some((u) => u.id === id)),
  );
  if (propriedade === "unica" && !unidadesSalvas["*"] && unidades.length === 1) unidadesSalvas["*"] = unidades[0].id;

  return {
    mapeamento: {
      versao: 1,
      abasIgnoradas: salvo?.abasIgnoradas ?? abas.filter((a) => abaIgnoradaPorPadrao(a.nome) || !a.cabecalho).map((a) => comparavel(a.nome)),
      colunas: escolhidas,
      valor,
      propriedade,
      unidades: unidadesSalvas,
    },
    colunasPerdidas,
  };
}

/** As colunas de cabeçalho das abas, sem repetir (a mesma coluna em todo mês). */
export function colunasDasAbas(abas: readonly { cabecalho: Cabecalho | null }[]): ColunaDoCabecalho[] {
  const vistas = new Map<string, ColunaDoCabecalho>();
  for (const a of abas) for (const c of a.cabecalho?.colunas ?? []) if (!vistas.has(c.chave)) vistas.set(c.chave, c);
  return [...vistas.values()];
}

function valoresDaColuna(abas: readonly { cabecalho: Cabecalho | null; amostra: CelulaBruta[][] }[], chave: string | undefined): string[] {
  if (!chave) return [];
  return abas.flatMap((a) => {
    const col = a.cabecalho?.colunas.find((c) => c.chave === chave);
    if (!col || !a.cabecalho) return [];
    return a.amostra.slice(a.cabecalho.linha + 1).map((l) => texto(celula(l[col.indice])));
  });
}

/**
 * Unidade provável de uma sigla: a sigla é uma palavra do nome, ou as
 * iniciais dele ("Bica Campo" → BC). Só sugestão: a tela mostra e deixa trocar.
 */
export function adivinharUnidade(sigla: string, unidades: readonly { id: string; nome: string }[]): string | null {
  const s = comparavel(sigla).replace(/ /g, "");
  if (!s) return null;
  const achadas = unidades.filter((u) => {
    const palavras = comparavel(u.nome).split(" ").filter(Boolean);
    return palavras.includes(s) || palavras.map((p) => p[0]).join("") === s || comparavel(u.nome).replace(/ /g, "") === s;
  });
  return achadas.length === 1 ? achadas[0].id : null;
}

// ---------------------------------------------------------------------
// Leitura de célula
// ---------------------------------------------------------------------

const celula = (c: CelulaBruta | undefined): string | number | null =>
  c === undefined || c === null ? null : typeof c === "boolean" ? String(c) : c;

/** "05/01/2026", "2026-01-05", ou o número de série do Excel. */
export function lerData(c: CelulaBruta | undefined): string | null {
  if (typeof c === "number") {
    // Série do Excel (dias desde 1899-12-30), entre 1954 e 2118.
    if (c < 20000 || c > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + Math.round(c) * 86_400_000).toISOString().slice(0, 10);
  }
  if (typeof c !== "string") return null;
  const t = c.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return valida(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return valida(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  return null;
}

function valida(ano: number, mes: number, dia: number): string | null {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Número de célula: o próprio número, ou texto em reais. "1.234,56",
 * "R$ 1234,56", "-50", "(50,00)" (negativo de contador) e "1234.56".
 * Ponto sozinho é milhar quando separa grupos de três ("1.234"), e decimal
 * nos outros casos.
 */
export function lerValor(c: CelulaBruta | undefined): number | null {
  if (c === null || c === undefined || c === "" || typeof c === "boolean") return null;
  if (typeof c === "number") return Number.isFinite(c) ? c : null;
  let t = c.replace(/[R$\s]/g, "");
  let negativo = false;
  if (/^\(.*\)$/.test(t)) {
    negativo = true;
    t = t.slice(1, -1);
  }
  if (t.startsWith("-")) {
    negativo = !negativo;
    t = t.slice(1);
  }
  if (!/^[\d.,]+$/.test(t)) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return negativo ? -n : n;
}

// ---------------------------------------------------------------------
// Conta e subconta
// ---------------------------------------------------------------------

/**
 * "1.Mão de obra (BC)" → código "1", nome "Mão de obra", sigla "BC" (com
 * sufixo). "1.1.Salários" → "1.1", "Salários". "13º salário" não tem código.
 */
export function lerNomeDeConta(bruto: string, comSufixo: boolean): { codigo: string | null; nome: string; sigla: string | null } {
  let t = texto(bruto);
  let sigla: string | null = null;
  if (comSufixo) {
    const s = t.match(SUFIXO);
    if (s) {
      t = s[1];
      sigla = s[2].trim();
    }
  }
  const c = t.match(/^(\d+(?:\.\d+)*)(?:\s*[.\-–)]\s*|\s+)(.+)$/);
  return c ? { codigo: c[1], nome: c[2].trim(), sigla } : { codigo: null, nome: t, sigla };
}

const slug = (nome: string) => comparavel(nome).replace(/ /g, "_");
/** A MESMA chave do script (0042): `d_mao_de_obra`, `d_mao_de_obra.salarios`. */
export const chaveDaConta = (nome: string, natureza: Natureza) => `${natureza === "receita" ? "r" : "d"}_${slug(nome)}`;
export const chaveDaSubconta = (chaveConta: string, nome: string) => `${chaveConta}.${slug(nome)}`;

const PARECE_RECEITA = /\b(receita|receitas|venda|vendas|recebimento|faturamento|rendimento|rendimentos)\b/;

// ---------------------------------------------------------------------
// Preparação: a planilha inteira, com o mapeamento e o estado do banco
// ---------------------------------------------------------------------

export type EstadoDoBanco = {
  rubricas: { chave: string; natureza: Natureza; pai: string | null }[];
  /** Nomes em `lower(trim())`, como o índice único do banco. */
  fornecedores: string[];
  contas: string[];
  /** `importacao_chave` já gravadas no contrato. */
  chaves: string[];
  /** `YYYY-MM-01` fechados em algum contrato do cliente. */
  mesesFechados: string[];
  /** Unidades do contrato. */
  unidades: string[];
};

export type SituacaoDaLinha = "entra" | "pendente" | "transferencia" | "ja_importada" | "mes_fechado" | "nao_lida";

export const ROTULOS_DA_SITUACAO: Record<SituacaoDaLinha, string> = {
  entra: "Entra",
  pendente: "Entra pendente (sem conta)",
  transferencia: "Transferência entre contas",
  ja_importada: "Já estava no Portal",
  mes_fechado: "Fora: mês fechado",
  nao_lida: "Fora: não lida",
};

export type LinhaDoRelatorio = {
  aba: string;
  /** Número da linha na aba, como o Excel mostra. */
  linha: number;
  data: string | null;
  descricao: string;
  conta: string;
  /** Positivo = entrada; negativo = saída. Nulo quando não se leu. */
  valor: number | null;
  situacao: SituacaoDaLinha;
  motivo: string | null;
  chave: string | null;
};

export type ContaNova = { conta: string; subconta: string | null; natureza: Natureza };

export type SaldoLidoDaPlanilha = { conta: string; competencia: string; saldo: number; origem: "abertura" | "fechamento"; aba: string };

export type LancamentoParaGravar = {
  chave: string;
  tipo: "movimento" | "transferencia";
  rubrica: string | null;
  sentido: "entrada" | "saida";
  unidade: string | null;
  descricao: string;
  valor: number;
  data: string;
  fornecedor: string | null;
  conta: string | null;
  conta_destino: string | null;
  forma: string | null;
  cheque: string | null;
};

export type DadosParaGravar = {
  plano: { chave: string; nome: string; natureza: Natureza; subcontas: { chave: string; nome: string }[] }[];
  fornecedores: string[];
  contas: string[];
  saldos: { conta: string; competencia: string; saldo: number }[];
  lancamentos: LancamentoParaGravar[];
};

/** Em centavos, para a soma não errar na casa decimal. */
export type Resumo = {
  lancamentos: number;
  classificados: number;
  entradas: number;
  saidas: number;
  transferencias: number;
  valorTransferido: number;
  pendentes: number;
  fornecedoresNovos: string[];
  contasBancariasNovas: string[];
  contasDoPlanoNovas: ContaNova[];
  jaImportadas: number;
  mesFechado: number;
  naoLidas: number;
  pessoasAnonimizadas: number;
  semPropriedade: number;
};

export type Preparacao = {
  resumo: Resumo;
  linhas: LinhaDoRelatorio[];
  saldos: SaldoLidoDaPlanilha[];
  /** Fechamento da planilha que não bate com a abertura do mês seguinte ou com o movimento. */
  avisosDeSaldo: string[];
  /** Siglas de propriedade achadas; as sem unidade escolhida aparecem com `unidade: null`. */
  siglas: { sigla: string; chave: string; unidade: string | null; linhas: number }[];
  planoNaoLido: { linha: number; texto: string }[];
  abasLidas: string[];
  dados: DadosParaGravar;
};

export class ErroDeMapeamento extends Error {}

type Lida = LancamentoLido & { aba: string; sigla: string | null };

const MAO_DE_OBRA = /\b(mao de obra|pessoal|folha de pagamento)\b/;

/** Decisões de 2026-12-09 (docs/06), as mesmas do script, mais "transferência" escrito. */
const tambemTransferencia = (l: Pick<LancamentoLido, "referente">) => {
  const r = comparavel(l.referente);
  return r === "caixa" || /\bemprestimo\b/.test(r) || /\btransf/.test(r);
};

const centavos = (v: number) => Math.round(v * 100);
const rotuloMes = (competencia: string) => `${competencia.slice(5, 7)}/${competencia.slice(0, 4)}`;
const proximoMes = (competencia: string) => {
  const [a, m] = competencia.split("-").map(Number);
  return m === 12 ? `${a + 1}-01-01` : `${a}-${String(m + 1).padStart(2, "0")}-01`;
};
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Plano de contas da aba "Plano de Contas": conta na primeira coluna, subconta na segunda (ou nas colunas de cabeçalho CONTA / SUB CONTA). */
function lerPlano(aba: AbaBruta, comSufixo: boolean) {
  let colConta = 0;
  let colSub = 1;
  let inicio = 0;
  for (let i = 0; i < Math.min(aba.linhas.length, 20); i++) {
    const idx = aba.linhas[i].findIndex((c) => typeof c === "string" && comparavel(c) === "conta");
    if (idx >= 0) {
      colConta = idx;
      const sub = aba.linhas[i].findIndex((c) => typeof c === "string" && /^sub ?conta$/.test(comparavel(c)));
      colSub = sub >= 0 ? sub : idx + 1;
      inicio = i + 1;
      break;
    }
  }
  const contas: { nome: string; codigo: string | null; subcontas: string[]; linha: number; receita: boolean }[] = [];
  const naoLido: { linha: number; texto: string }[] = [];
  let receitas = false;
  const naturezaPorNome = new Map<string, Natureza>();
  for (let i = inicio; i < aba.linhas.length; i++) {
    const conta = texto(celula(aba.linhas[i][colConta]));
    const sub = texto(celula(aba.linhas[i][colSub]));
    if (conta) {
      const lida = lerNomeDeConta(conta, comSufixo);
      // Convenção do modelo e da Bica: despesas primeiro; as receitas depois,
      // com código de zero à esquerda ("01.Receitas").
      if (lida.codigo?.startsWith("0")) receitas = true;
      contas.push({ nome: lida.nome, codigo: lida.codigo, subcontas: [], linha: i + 1, receita: receitas });
    }
    if (sub) {
      const atual = contas[contas.length - 1];
      if (!atual) naoLido.push({ linha: i + 1, texto: sub });
      else atual.subcontas.push(lerNomeDeConta(sub, false).nome);
    }
  }
  // Conta sem código e sem subconta é texto solto ("Substitua pelo plano…"), não conta.
  const validas = contas.filter((c) => {
    if (c.codigo || c.subcontas.length) return true;
    naoLido.push({ linha: c.linha, texto: c.nome });
    return false;
  });
  // Só com a seção de receitas marcada a posição diz a natureza; sem ela, não se sabe pelo plano.
  if (receitas) for (const c of validas) naturezaPorNome.set(comparavel(c.nome), c.receita ? "receita" : "despesa");
  return { contas: validas, naoLido, naturezaPorNome };
}

/** Saldos acima do cabeçalho: "SALDO INICIAL"/"SALDO FINAL", com a data à esquerda e banco e valor à direita. */
function lerSaldos(aba: AbaBruta, ate: number) {
  const saldos: { conta: string; valor: number; data: string | null; origem: "abertura" | "fechamento" }[] = [];
  for (let i = 0; i < ate; i++) {
    const linha = aba.linhas[i] ?? [];
    linha.forEach((c, j) => {
      if (typeof c !== "string") return;
      const t = comparavel(c);
      const origem = /^saldo (inicial|anterior|de abertura)$/.test(t) ? "abertura" : /^saldo (final|de fechamento)$/.test(t) ? "fechamento" : null;
      if (!origem) return;
      const conta = texto(celula(linha[j + 1]));
      const valor = lerValor(linha[j + 2]);
      if (conta && valor !== null) saldos.push({ conta, valor, data: lerData(linha[j - 1]), origem });
    });
  }
  return saldos;
}

export function prepararImportacao(abas: readonly AbaBruta[], m: Mapeamento, banco: EstadoDoBanco): Preparacao {
  if (!m.colunas.data) throw new ErroDeMapeamento("Escolha a coluna da data.");
  if (m.valor === "duas_colunas" && !m.colunas.entrada && !m.colunas.saida) throw new ErroDeMapeamento("Escolha as colunas de entrada e de saída.");
  if (m.valor === "coluna_com_sinal" && !m.colunas.valor) throw new ErroDeMapeamento("Escolha a coluna do valor.");
  if (m.propriedade === "coluna" && !m.colunas.propriedade) throw new ErroDeMapeamento("Escolha a coluna da propriedade, ou outro jeito de dizer a propriedade.");
  if (m.propriedade === "unica" && banco.unidades.length > 0 && !m.unidades["*"]) throw new ErroDeMapeamento("Escolha a propriedade do contrato.");

  const comSufixo = m.propriedade === "sufixo";
  const ignoradas = new Set(m.abasIgnoradas);
  const abaDoPlano = abas.find((a) => ehAbaDoPlano(a.nome));
  const plano = abaDoPlano ? lerPlano(abaDoPlano, comSufixo) : { contas: [], naoLido: [], naturezaPorNome: new Map<string, Natureza>() };

  // 1. Leitura das abas de lançamento
  const linhas: LinhaDoRelatorio[] = [];
  const lidas: Lida[] = [];
  const linhaDe = new Map<Lida, LinhaDoRelatorio>();
  const saldosBrutos: (ReturnType<typeof lerSaldos>[number] & { aba: string; mes: string | null })[] = [];
  const abasLidas: string[] = [];

  for (const aba of abas) {
    if (ignoradas.has(comparavel(aba.nome)) || aba === abaDoPlano) continue;
    const cab = acharCabecalho(aba.linhas);
    if (!cab) continue;
    abasLidas.push(aba.nome);
    const col = (campo: Campo) => {
      const chave = m.colunas[campo];
      return chave ? (cab.colunas.find((c) => c.chave === chave)?.indice ?? -1) : -1;
    };
    const idx = Object.fromEntries(CAMPOS.map((c) => [c, col(c)])) as Record<Campo, number>;
    const de = (l: CelulaBruta[], campo: Campo) => (idx[campo] >= 0 ? l[idx[campo]] : null);
    const daAba: Lida[] = [];

    for (let i = cab.linha + 1; i < aba.linhas.length; i++) {
      const l = aba.linhas[i] ?? [];
      if (l.every((c) => c === null || c === "")) continue;
      const data = lerData(de(l, "data"));
      let entrada: number | null = null;
      let saida: number | null = null;
      let problema: string | null = null;
      if (m.valor === "duas_colunas") {
        entrada = lerValor(de(l, "entrada")) || null;
        saida = lerValor(de(l, "saida")) || null;
        if (entrada !== null && saida !== null) problema = "entrada e saída na mesma linha";
        else if ((entrada ?? 0) < 0 || (saida ?? 0) < 0) problema = "valor negativo";
      } else {
        const v = lerValor(de(l, "valor")) || null;
        if (v !== null && v > 0) entrada = v;
        if (v !== null && v < 0) saida = -v;
      }
      const temValor = entrada !== null || saida !== null;
      const brutoDaData = de(l, "data");
      // Sem data e sem valor: nota, total ou linha de rodapé — não é lançamento.
      if (!data && !temValor && !problema) continue;
      const fornecedor = texto(celula(de(l, "fornecedor")));
      const referente = texto(celula(de(l, "descricao")));
      const conta = texto(celula(de(l, "conta")));
      const valorMostrado = entrada ?? (saida !== null ? -saida : null);
      const registro: LinhaDoRelatorio = {
        aba: aba.nome,
        linha: i + 1,
        data,
        descricao: referente || fornecedor,
        conta,
        valor: valorMostrado,
        situacao: "nao_lida",
        motivo: null,
        chave: null,
      };
      linhas.push(registro);
      if (!problema && !data) problema = brutoDaData === null || brutoDaData === "" ? "sem data" : "data ilegível";
      if (!problema && !temValor) problema = "sem valor";
      if (problema) {
        registro.motivo = problema;
        continue;
      }
      const lida: Lida = {
        aba: aba.nome,
        linha: i + 1,
        data: data!,
        fornecedor,
        referente,
        conta,
        subconta: texto(celula(de(l, "subconta"))),
        caixa: texto(celula(de(l, "banco"))),
        forma: texto(celula(de(l, "forma"))),
        entrada,
        saida,
        sigla: m.propriedade === "coluna" ? texto(celula(de(l, "propriedade"))) || null : null,
      };
      daAba.push(lida);
      lidas.push(lida);
      linhaDe.set(lida, registro);
    }

    // O saldo é da aba: vale o mês dos lançamentos dela (o mesmo ajuste do script, 2026-12-14).
    const mes = daAba[0] ? `${daAba[0].data.slice(0, 7)}-01` : null;
    for (const s of lerSaldos(aba, cab.linha)) saldosBrutos.push({ ...s, aba: aba.nome, mes });
  }

  // 2. Mão de obra anonimizada antes de tudo (decisão de 2026-12-18; a mesma regra do script).
  const anonimo = anonimizarMaoDeObra(lidas, (l) => MAO_DE_OBRA.test(comparavel(l.conta)));
  const anonimizadas = anonimo.lancamentos as Lida[];
  anonimizadas.forEach((l, i) => {
    const registro = linhaDe.get(lidas[i])!;
    registro.descricao = l.referente || l.fornecedor;
    linhaDe.set(l, registro);
  });
  const chaves = chavesDeImportacao(anonimizadas);

  // 3. Natureza de cada conta: banco > plano (seção de receitas) > lado dos lançamentos > nome.
  const naturezasNoBanco = new Map<string, Set<Natureza>>();
  for (const r of banco.rubricas) {
    if (r.pai) continue;
    const nome = r.chave.slice(2);
    const set = naturezasNoBanco.get(nome) ?? new Set<Natureza>();
    set.add(r.natureza);
    naturezasNoBanco.set(nome, set);
  }
  const ladoDasContas = new Map<string, { entradas: number; saidas: number }>();
  for (const l of anonimizadas) {
    if (!l.conta) continue;
    const nome = slug(lerNomeDeConta(l.conta, comSufixo).nome);
    const lado = ladoDasContas.get(nome) ?? { entradas: 0, saidas: 0 };
    if (l.entrada !== null) lado.entradas += 1;
    else lado.saidas += 1;
    ladoDasContas.set(nome, lado);
  }
  const naturezasDaConta = (nome: string): Set<Natureza> => {
    const s = slug(nome);
    const doBanco = naturezasNoBanco.get(s);
    if (doBanco?.size) return doBanco;
    const doPlano = plano.naturezaPorNome.get(comparavel(nome));
    if (doPlano) return new Set([doPlano]);
    const lado = ladoDasContas.get(s);
    if (lado) return new Set([lado.entradas > lado.saidas ? "receita" : "despesa"]);
    return new Set([PARECE_RECEITA.test(comparavel(nome)) ? "receita" : "despesa"]);
  };

  // 4. Transferências: as palavras das decisões, ou o par espelhado sem conta
  //    (mesmo dia, mesmo valor, uma saída e uma entrada em caixas diferentes) — o modelo ensina assim.
  const semConta = anonimizadas.filter((l) => !l.conta);
  const transferencia = new Set<Lida>(semConta.filter((l) => ehTransferencia(l) || tambemTransferencia(l)));
  const soltas = semConta.filter((l) => !transferencia.has(l));
  for (const s of soltas) {
    if (transferencia.has(s) || s.saida === null || !s.caixa) continue;
    const par = soltas.find(
      (e) => !transferencia.has(e) && e.entrada !== null && e.data === s.data && centavos(e.entrada) === centavos(s.saida!) && e.caixa && comparavel(e.caixa) !== comparavel(s.caixa),
    );
    if (par) {
      transferencia.add(s);
      transferencia.add(par);
    }
  }

  // 5. Classificação
  const chavesNoBanco = new Set(banco.chaves);
  const fechados = new Set(banco.mesesFechados);
  const unidadesDoContrato = new Set(banco.unidades);
  const siglas = new Map<string, { sigla: string; chave: string; unidade: string | null; linhas: number }>();
  const contasUsadas = new Map<string, { nome: string; natureza: Natureza; subcontas: Map<string, string> }>();
  const lancamentos: LancamentoParaGravar[] = [];
  const entram: Lida[] = [];
  let semPropriedade = 0;

  const unidadeDa = (sigla: string | null): { unidade: string | null; erro: string | null } => {
    if (m.propriedade === "unica") return { unidade: m.unidades["*"] ?? null, erro: null };
    if (!sigla) return { unidade: null, erro: null };
    const chave = comparavel(sigla);
    const unidade = m.unidades[chave] ?? null;
    const atual = siglas.get(chave) ?? { sigla, chave, unidade, linhas: 0 };
    atual.linhas += 1;
    siglas.set(chave, atual);
    if (!unidade) return { unidade: null, erro: `propriedade "${sigla}" sem unidade escolhida` };
    if (!unidadesDoContrato.has(unidade)) return { unidade: null, erro: `a unidade escolhida para "${sigla}" não é deste contrato` };
    return { unidade, erro: null };
  };

  anonimizadas.forEach((l, i) => {
    const registro = linhaDe.get(l)!;
    const chave = chaves[i];
    registro.chave = chave;
    const sentido = l.entrada !== null ? "entrada" : "saida";
    const valor = (l.entrada ?? l.saida)!;
    const forma = l.forma ? formaDaPlanilha(l.forma) : null;
    const descricao = (() => {
      const base = l.referente || l.fornecedor || l.subconta || "Lançamento importado";
      return l.forma && !forma ? `${base} · ${l.forma}` : base;
    })();
    const competencia = `${l.data.slice(0, 7)}-01`;
    const fora = (situacao: SituacaoDaLinha, motivo: string | null = null) => {
      registro.situacao = situacao;
      registro.motivo = motivo;
    };

    const base = {
      chave,
      sentido,
      descricao,
      valor,
      data: l.data,
      fornecedor: l.fornecedor || null,
      forma: forma?.forma ?? null,
      cheque: forma?.chequeNumero ?? null,
    } as const;

    let item: LancamentoParaGravar;
    if (transferencia.has(l)) {
      if (!l.caixa) return fora("nao_lida", "transferência sem banco/caixa");
      item = { ...base, tipo: "transferencia", rubrica: null, unidade: null, conta: sentido === "saida" ? l.caixa : null, conta_destino: sentido === "entrada" ? l.caixa : null };
      registro.situacao = "transferencia";
    } else if (!l.conta) {
      const { unidade, erro } = unidadeDa(l.sigla);
      if (erro) return fora("nao_lida", erro);
      item = { ...base, tipo: "movimento", rubrica: null, unidade, conta: l.caixa || null, conta_destino: null };
      registro.situacao = "pendente";
      registro.motivo = "sem conta: aparece nas pendências do fechamento";
    } else {
      const conta = lerNomeDeConta(l.conta, comSufixo);
      if (!conta.nome) return fora("nao_lida", "conta ilegível");
      const natureza: Natureza = sentido === "entrada" ? "receita" : "despesa";
      if (!naturezasDaConta(conta.nome).has(natureza)) {
        return fora("nao_lida", sentido === "entrada" ? `entrada numa conta de despesa (${conta.nome})` : `saída numa conta de receita (${conta.nome})`);
      }
      const { unidade, erro } = unidadeDa(comSufixo ? conta.sigla : l.sigla);
      if (erro) return fora("nao_lida", erro);
      const chaveConta = chaveDaConta(conta.nome, natureza);
      const usada = contasUsadas.get(chaveConta) ?? { nome: conta.nome, natureza, subcontas: new Map<string, string>() };
      contasUsadas.set(chaveConta, usada);
      let rubrica = chaveConta;
      if (l.subconta) {
        const sub = lerNomeDeConta(l.subconta, false).nome;
        rubrica = chaveDaSubconta(chaveConta, sub);
        usada.subcontas.set(rubrica, sub);
      }
      item = { ...base, tipo: "movimento", rubrica, unidade, conta: l.caixa || null, conta_destino: null };
      registro.situacao = "entra";
      if (!unidade && banco.unidades.length > 0) semPropriedade += 1;
    }

    if (chavesNoBanco.has(chave)) return fora("ja_importada");
    if (fechados.has(competencia)) return fora("mes_fechado", `o mês ${rotuloMes(competencia)} está fechado`);
    lancamentos.push(item);
    entram.push(l);
  });

  // 6. Plano a gravar: o da aba do plano e o que os lançamentos usam.
  const existentes = new Set(banco.rubricas.map((r) => r.chave));
  const planoFinal = new Map<string, DadosParaGravar["plano"][number]>();
  const contasDoPlanoNovas: ContaNova[] = [];
  const acrescentar = (nome: string, natureza: Natureza, subcontas: Iterable<[string, string]>) => {
    const chave = chaveDaConta(nome, natureza);
    const conta = planoFinal.get(chave) ?? { chave, nome, natureza, subcontas: [] };
    planoFinal.set(chave, conta);
    if (!existentes.has(chave) && !contasDoPlanoNovas.some((c) => c.subconta === null && chaveDaConta(c.conta, c.natureza) === chave)) {
      contasDoPlanoNovas.push({ conta: nome, subconta: null, natureza });
    }
    for (const [chaveSub, nomeSub] of subcontas) {
      if (conta.subcontas.some((s) => s.chave === chaveSub)) continue;
      conta.subcontas.push({ chave: chaveSub, nome: nomeSub });
      if (!existentes.has(chaveSub)) contasDoPlanoNovas.push({ conta: nome, subconta: nomeSub, natureza });
    }
  };
  for (const c of plano.contas) {
    const naturezas = naturezasDaConta(c.nome);
    for (const natureza of naturezas) {
      const chave = chaveDaConta(c.nome, natureza);
      acrescentar(c.nome, natureza, c.subcontas.map((s) => [chaveDaSubconta(chave, s), s] as [string, string]));
    }
  }
  for (const [, c] of contasUsadas) acrescentar(c.nome, c.natureza, c.subcontas);

  // 7. Saldos: abertura do mês da aba; o fechamento vira a abertura do mês
  //    seguinte quando a planilha não traz essa abertura (como o fechamento do Portal, 0050).
  const avisosDeSaldo: string[] = [];
  const saldos: SaldoLidoDaPlanilha[] = [];
  const chaveSaldo = (conta: string, mes: string) => `${comparavel(conta)}|${mes}`;
  const aberturas = new Map<string, SaldoLidoDaPlanilha>();
  for (const s of saldosBrutos.filter((x) => x.origem === "abertura")) {
    const mes = s.mes ?? (s.data ? `${s.data.slice(0, 7)}-01` : null);
    if (!mes) continue;
    const saldo = { conta: s.conta, competencia: mes, saldo: s.valor, origem: "abertura" as const, aba: s.aba };
    aberturas.set(chaveSaldo(s.conta, mes), saldo);
    saldos.push(saldo);
  }
  for (const s of saldosBrutos.filter((x) => x.origem === "fechamento")) {
    const mes = s.mes ?? (s.data ? `${s.data.slice(0, 7)}-01` : null);
    if (!mes) continue;
    const seguinte = proximoMes(mes);
    const abertura = aberturas.get(chaveSaldo(s.conta, seguinte));
    if (abertura) {
      if (centavos(abertura.saldo) !== centavos(s.valor)) {
        avisosDeSaldo.push(
          `${s.conta}: o saldo final de ${rotuloMes(mes)} (${reais(centavos(s.valor))}) não é o inicial de ${rotuloMes(seguinte)} (${reais(centavos(abertura.saldo))}). Vale o inicial.`,
        );
      }
    } else {
      saldos.push({ conta: s.conta, competencia: seguinte, saldo: s.valor, origem: "fechamento", aba: s.aba });
    }
    // Conferência: abertura + movimento do mês = saldo final da planilha.
    const inicio = aberturas.get(chaveSaldo(s.conta, mes));
    if (inicio) {
      let calculado = centavos(inicio.saldo);
      for (const l of anonimizadas) {
        if (`${l.data.slice(0, 7)}-01` !== mes || comparavel(l.caixa) !== comparavel(s.conta)) continue;
        const r = linhaDe.get(l)!;
        if (r.situacao === "nao_lida") continue;
        calculado += centavos(l.entrada ?? 0) - centavos(l.saida ?? 0);
      }
      if (calculado !== centavos(s.valor)) {
        avisosDeSaldo.push(
          `${s.conta}, ${rotuloMes(mes)}: a planilha fecha em ${reais(centavos(s.valor))}, e a abertura mais o movimento dá ${reais(calculado)} (diferença de ${reais(centavos(s.valor) - calculado)}).`,
        );
      }
    }
  }
  const saldosParaGravar = saldos.filter((s) => !fechados.has(s.competencia));

  // 8. Cadastros novos
  const fornecedores = [...new Map(entram.map((l) => l.fornecedor).filter(Boolean).map((n) => [n.toLowerCase(), n] as const)).values()].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
  const contas = [
    ...new Map(
      [...saldosParaGravar.map((s) => s.conta), ...entram.map((l) => l.caixa)].filter(Boolean).map((n) => [n.toLowerCase(), n] as const),
    ).values(),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const fornecedoresNoBanco = new Set(banco.fornecedores);
  const contasNoBanco = new Set(banco.contas);

  // 9. Resumo
  const movimentos = lancamentos.filter((l) => l.tipo === "movimento");
  const transferencias = lancamentos.filter((l) => l.tipo === "transferencia");
  const soma = (xs: LancamentoParaGravar[]) => xs.reduce((s, l) => s + centavos(l.valor), 0);
  const resumo: Resumo = {
    lancamentos: lancamentos.length,
    classificados: movimentos.filter((l) => l.rubrica).length,
    entradas: soma(movimentos.filter((l) => l.sentido === "entrada")),
    saidas: soma(movimentos.filter((l) => l.sentido === "saida")),
    transferencias: transferencias.length,
    valorTransferido: soma(transferencias.filter((l) => l.sentido === "saida")),
    pendentes: movimentos.filter((l) => !l.rubrica).length,
    fornecedoresNovos: fornecedores.filter((f) => !fornecedoresNoBanco.has(f.toLowerCase())),
    contasBancariasNovas: contas.filter((c) => !contasNoBanco.has(c.toLowerCase())),
    contasDoPlanoNovas,
    jaImportadas: linhas.filter((l) => l.situacao === "ja_importada").length,
    mesFechado: linhas.filter((l) => l.situacao === "mes_fechado").length,
    naoLidas: linhas.filter((l) => l.situacao === "nao_lida").length,
    pessoasAnonimizadas: anonimo.pessoas.length,
    semPropriedade,
  };

  return {
    resumo,
    linhas,
    saldos,
    avisosDeSaldo,
    siglas: [...siglas.values()].sort((a, b) => a.sigla.localeCompare(b.sigla, "pt-BR")),
    planoNaoLido: plano.naoLido,
    abasLidas,
    dados: {
      plano: [...planoFinal.values()],
      fornecedores,
      contas,
      saldos: saldosParaGravar.map((s) => ({ conta: s.conta, competencia: s.competencia, saldo: s.saldo })),
      lancamentos,
    },
  };
}

// ---------------------------------------------------------------------
// Relatório exportável
// ---------------------------------------------------------------------

/** CSV para o Excel-BR: `;`, vírgula decimal, BOM para o acento abrir certo. */
export function relatorioEmCsv(linhas: readonly LinhaDoRelatorio[]): string {
  const campo = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const cabecalho = ["Aba", "Linha", "Data", "Descrição", "Conta", "Valor", "Situação", "Motivo"];
  const corpo = linhas.map((l) =>
    [
      l.aba,
      String(l.linha),
      l.data ? `${l.data.slice(8, 10)}/${l.data.slice(5, 7)}/${l.data.slice(0, 4)}` : "",
      l.descricao,
      l.conta,
      l.valor === null ? "" : l.valor.toFixed(2).replace(".", ","),
      ROTULOS_DA_SITUACAO[l.situacao],
      l.motivo ?? "",
    ]
      .map(campo)
      .join(";"),
  );
  return `﻿${[cabecalho.join(";"), ...corpo].join("\r\n")}\r\n`;
}
