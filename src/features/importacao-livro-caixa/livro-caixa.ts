/**
 * Leitura do livro caixa de uma fazenda em planilha (roadmap Bica, prompts 2
 * e 3). Puro e sem import nenhum: roda no Vitest e no script de importação
 * (`node scripts/importar-livro-caixa.mts`, com o strip de tipos do Node),
 * que não resolve o alias `@/`.
 *
 * Nada aqui chuta. O que não se reconhece volta numa lista para alguém
 * conferir — a importação para, não "ajusta".
 */

export type Celula = string | number | boolean | Date | null | undefined;
export type Natureza = "receita" | "despesa";

// ---------------------------------------------------------------------
// Texto
// ---------------------------------------------------------------------

export function texto(celula: Celula): string {
  if (celula === null || celula === undefined) return "";
  if (celula instanceof Date) return celula.toISOString().slice(0, 10);
  return String(celula).replace(/\s+/g, " ").trim();
}

/** Para comparar nomes: sem acento, minúsculo, espaços simples. */
export function comparavel(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function slug(nome: string): string {
  return comparavel(nome).replace(/ /g, "_");
}

// ---------------------------------------------------------------------
// Plano de contas
// ---------------------------------------------------------------------

export type ContaLida = { codigo: string; nome: string; propriedade: string | null };

/**
 * "1.Mão de obra (BC)" → { codigo: "1", nome: "Mão de obra", propriedade: "BC" }
 * "18. Juros… (SGF-INV)" → propriedade "SGF-INV"; "38.Frete BICA-SGF" → sem propriedade.
 */
export function lerConta(bruto: string): ContaLida | null {
  const t = texto(bruto);
  const m = t.match(/^(\d+)\s*\.\s*(.+?)\s*(?:\(([^()]+)\))?$/);
  if (!m) return null;
  return { codigo: m[1], nome: m[2].trim(), propriedade: m[3]?.trim() ?? null };
}

/** "1.1.Salários" → { codigo: "1.1", nome: "Salários" }; "39.1 Impostos e Taxas" também. */
export function lerSubconta(bruto: string): { codigo: string; nome: string } | null {
  const t = texto(bruto);
  const m = t.match(/^(\d+\.\d+)\s*\.?\s*(.+)$/);
  if (!m) return null;
  return { codigo: m[1], nome: m[2].trim() };
}

/**
 * Natureza pela seção da aba, a convenção da planilha: primeiro as despesas
 * (1–43), depois as receitas (01–20). O código sozinho não basta — "10" é
 * despesa (Equinos de Serviço) e também receita (Agricultura). A seção de
 * receitas começa na primeira conta com zero à esquerda.
 */
export function comecaReceitas(codigo: string): boolean {
  return codigo.startsWith("0");
}

export type SubcontaUnificada = { chave: string; nome: string; lados: string[] };
export type ContaUnificada = {
  chave: string;
  nome: string;
  natureza: Natureza;
  lados: string[];
  subcontas: SubcontaUnificada[];
};

export type PlanoUnificado = {
  contas: ContaUnificada[];
  /** Conta que só existe numa propriedade. */
  contasDeUmLado: { conta: string; natureza: Natureza; lado: string }[];
  /** Subconta de conta presente nos dois lados, mas que só existe num. */
  subcontasDeUmLado: { conta: string; subconta: string; lado: string }[];
  /** Contas sem propriedade no nome, que não entram (ex.: Frete BICA-SGF). */
  descartadas: { conta: string; subcontas: string[] }[];
  /** Linhas que não se leram como conta/subconta. */
  ilegiveis: { linha: number; conta: string; subconta: string }[];
  /** Total de contas na planilha, antes de unificar. */
  contasNaPlanilha: number;
  /** "texto da conta" + "texto da subconta" da planilha → chave da subconta. */
  chavePorTexto: Map<string, string>;
};

export const chaveDoTexto = (conta: string, subconta: string) => `${comparavel(conta)}|${comparavel(subconta)}`;

/**
 * Une o plano duplicado por propriedade: "Mão de obra (BC)" e "Mão de obra
 * (SGF-INV)" viram uma conta só, e a propriedade passa a ser campo do
 * lançamento. As subcontas são a UNIÃO dos dois lados; o que só existe de um
 * lado volta listado para conferência.
 *
 * `linhas`: [conta, subconta] na ordem da aba "Plano de Contas" — a conta só
 * vem na primeira linha do grupo; as seguintes herdam.
 */
export function unificarPlano(linhas: readonly { linha: number; conta: Celula; subconta: Celula }[]): PlanoUnificado {
  const porChave = new Map<string, ContaUnificada>();
  const ladosDaConta = new Map<string, Set<string>>();
  const descartadas = new Map<string, string[]>();
  const ilegiveis: PlanoUnificado["ilegiveis"] = [];
  const chavePorTexto = new Map<string, string>();
  let contasNaPlanilha = 0;
  let natureza: Natureza = "despesa";

  let atual: { conta: ContaUnificada | null; lado: string | null; textoConta: string; descartada: string | null } | null = null;

  for (const { linha, conta, subconta } of linhas) {
    const textoConta = texto(conta);
    const textoSub = texto(subconta);
    if (!textoConta && !textoSub) continue;
    if (comparavel(textoConta) === "conta") continue; // cabeçalho

    if (textoConta) {
      const lida = lerConta(textoConta);
      if (!lida) {
        ilegiveis.push({ linha, conta: textoConta, subconta: textoSub });
        atual = null;
        continue;
      }
      contasNaPlanilha += 1;
      if (comecaReceitas(lida.codigo)) natureza = "receita";
      if (!lida.propriedade) {
        descartadas.set(textoConta, []);
        atual = { conta: null, lado: null, textoConta, descartada: textoConta };
      } else {
        const chave = `${natureza === "receita" ? "r" : "d"}_${slug(lida.nome)}`;
        let unificada = porChave.get(chave);
        if (!unificada) {
          unificada = { chave, nome: lida.nome, natureza, lados: [], subcontas: [] };
          porChave.set(chave, unificada);
          ladosDaConta.set(chave, new Set());
        }
        if (!unificada.lados.includes(lida.propriedade)) unificada.lados.push(lida.propriedade);
        ladosDaConta.get(chave)!.add(lida.propriedade);
        atual = { conta: unificada, lado: lida.propriedade, textoConta, descartada: null };
      }
    }

    if (!textoSub) continue;
    if (!atual) {
      ilegiveis.push({ linha, conta: textoConta, subconta: textoSub });
      continue;
    }
    if (atual.descartada) {
      descartadas.get(atual.descartada)!.push(textoSub);
      continue;
    }
    const sub = lerSubconta(textoSub);
    if (!sub || !atual.conta || !atual.lado) {
      ilegiveis.push({ linha, conta: textoConta, subconta: textoSub });
      continue;
    }
    const chaveSub = `${atual.conta.chave}.${slug(sub.nome)}`;
    let existente = atual.conta.subcontas.find((s) => s.chave === chaveSub);
    if (!existente) {
      existente = { chave: chaveSub, nome: sub.nome, lados: [] };
      atual.conta.subcontas.push(existente);
    }
    if (!existente.lados.includes(atual.lado)) existente.lados.push(atual.lado);
    chavePorTexto.set(chaveDoTexto(atual.textoConta, textoSub), chaveSub);
  }

  const contas = [...porChave.values()];
  const todosOsLados = [...new Set(contas.flatMap((c) => c.lados))];
  const contasDeUmLado = contas
    .filter((c) => c.lados.length === 1 && todosOsLados.length > 1)
    .map((c) => ({ conta: c.nome, natureza: c.natureza, lado: c.lados[0] }));
  const subcontasDeUmLado = contas
    .filter((c) => c.lados.length > 1)
    .flatMap((c) =>
      c.subcontas.filter((s) => s.lados.length < c.lados.length).map((s) => ({ conta: c.nome, subconta: s.nome, lado: s.lados.join(", ") })),
    );

  return {
    contas,
    contasDeUmLado,
    subcontasDeUmLado,
    descartadas: [...descartadas.entries()].map(([conta, subcontas]) => ({ conta, subcontas })),
    ilegiveis,
    contasNaPlanilha,
    chavePorTexto,
  };
}

// ---------------------------------------------------------------------
// Aba mensal do livro caixa
// ---------------------------------------------------------------------

export type SaldoLido = { linha: number; data: string; conta: string; valor: number };

export type LancamentoLido = {
  linha: number;
  /** `YYYY-MM-DD`. */
  data: string;
  fornecedor: string;
  referente: string;
  conta: string;
  subconta: string;
  caixa: string;
  /** Coluna "N.º CHEQUE / NF": forma de pagamento em texto livre, às vezes com número. */
  forma: string;
  entrada: number | null;
  saida: number | null;
};

export type AbaLida = {
  saldosIniciais: SaldoLido[];
  lancamentos: LancamentoLido[];
  /** Linha com data mas sem valor, ou com entrada e saída ao mesmo tempo. */
  estranhas: { linha: number; motivo: string }[];
  linhaDoCabecalho: number | null;
};

function data(celula: Celula): string | null {
  if (celula instanceof Date) return celula.toISOString().slice(0, 10);
  if (typeof celula === "string" && /^\d{4}-\d{2}-\d{2}/.test(celula)) return celula.slice(0, 10);
  if (typeof celula === "string") {
    const m = celula.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

function numero(celula: Celula): number | null {
  if (celula === null || celula === undefined || celula === "") return null;
  if (typeof celula === "number") return Number.isFinite(celula) ? celula : null;
  const t = String(celula).replace(/[R$\s.]/g, "").replace(",", ".");
  const n = Number(t);
  return t && Number.isFinite(n) ? n : null;
}

/**
 * Uma aba mensal. O cabeçalho não está sempre na mesma linha: é a linha cujo
 * A = "DATA" e B começa com "FORNECEDOR". Acima dele vêm os saldos (linhas
 * "SALDO INICIAL": data, banco, valor nas colunas A–D). Abaixo, cada linha com
 * data na coluna A é um lançamento; sem data, não é.
 *
 * `linhas[i]` = células da linha i+1, a partir da coluna A.
 */
export function lerAbaMensal(linhas: readonly Celula[][]): AbaLida {
  const cabecalho = linhas.findIndex(
    (l) => comparavel(texto(l[0])) === "data" && comparavel(texto(l[1])).startsWith("fornecedor"),
  );
  const saldosIniciais: SaldoLido[] = [];
  const lancamentos: LancamentoLido[] = [];
  const estranhas: AbaLida["estranhas"] = [];

  const fimDosSaldos = cabecalho === -1 ? linhas.length : cabecalho;
  for (let i = 0; i < fimDosSaldos; i++) {
    const l = linhas[i];
    if (comparavel(texto(l[1])) !== "saldo inicial") continue;
    const d = data(l[0]);
    const valor = numero(l[3]);
    if (d && valor !== null) saldosIniciais.push({ linha: i + 1, data: d, conta: texto(l[2]), valor });
  }

  if (cabecalho === -1) return { saldosIniciais, lancamentos, estranhas, linhaDoCabecalho: null };

  for (let i = cabecalho + 1; i < linhas.length; i++) {
    const l = linhas[i];
    const d = data(l[0]);
    if (!d) continue;
    const entrada = numero(l[7]);
    const saida = numero(l[8]);
    const lancamento: LancamentoLido = {
      linha: i + 1,
      data: d,
      fornecedor: texto(l[1]),
      referente: texto(l[2]),
      conta: texto(l[3]),
      subconta: texto(l[4]),
      caixa: texto(l[5]),
      forma: texto(l[6]),
      entrada: entrada || null,
      saida: saida || null,
    };
    if (lancamento.entrada === null && lancamento.saida === null) {
      estranhas.push({ linha: i + 1, motivo: "data sem entrada nem saída" });
      continue;
    }
    if (lancamento.entrada !== null && lancamento.saida !== null) {
      estranhas.push({ linha: i + 1, motivo: "entrada e saída na mesma linha" });
    }
    lancamentos.push(lancamento);
  }
  return { saldosIniciais, lancamentos, estranhas, linhaDoCabecalho: cabecalho + 1 };
}

/** Fornecedores distintos, sem diferença de caixa e espaço — como o índice único do banco (0039). */
export function fornecedoresDistintos(lancamentos: readonly Pick<LancamentoLido, "fornecedor">[]): string[] {
  const vistos = new Map<string, string>();
  for (const { fornecedor } of lancamentos) {
    const nome = texto(fornecedor);
    if (!nome) continue;
    const chave = nome.toLowerCase();
    if (!vistos.has(chave)) vistos.set(chave, nome);
  }
  return [...vistos.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
