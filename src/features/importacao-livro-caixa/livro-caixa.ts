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

// ---------------------------------------------------------------------
// Classificação dos lançamentos (prompt 3)
// ---------------------------------------------------------------------

export type Forma = "pix" | "ted" | "cartao" | "boleto" | "dinheiro" | "cheque" | "bankline" | "saque";

const FORMAS_DIRETAS: Record<string, Forma> = {
  pix: "pix",
  ted: "ted",
  doc: "ted",
  cartao: "cartao",
  "cartao de credito": "cartao",
  "cartao de debito": "cartao",
  boleto: "boleto",
  dinheiro: "dinheiro",
  especie: "dinheiro",
  bankline: "bankline",
  "bank line": "bankline",
  saque: "saque",
};

/**
 * A mesma regra de `normalizarFormaDePagamento()` (src/features/alimentacoes),
 * repetida aqui porque este módulo não importa nada (o script roda sem o
 * alias `@/`). O teste de unidade compara as duas com os mesmos casos.
 */
export function formaDaPlanilha(bruto: string): { forma: Forma; chequeNumero: string | null } | null {
  const t = comparavel(bruto);
  if (!t) return null;
  if (/^(cheque|ch|chq)( |$)/.test(t)) {
    const numeros = t.match(/\d+/g);
    return { forma: "cheque", chequeNumero: numeros ? numeros[numeros.length - 1] : null };
  }
  const forma = FORMAS_DIRETAS[t];
  return forma ? { forma, chequeNumero: null } : null;
}

/** Aplicação, resgate e saque sem conta: o dinheiro só mudou de lugar. */
export function ehTransferencia(l: Pick<LancamentoLido, "conta" | "referente">): boolean {
  return !l.conta && /\b(aplica|resgat|saque)/.test(comparavel(l.referente));
}

export type Movimento = {
  lancamento: LancamentoLido;
  chaveDaSubconta: string;
  natureza: Natureza;
  propriedade: string;
  valor: number;
  forma: { forma: Forma; chequeNumero: string | null } | null;
};

export type Transferencia = { lancamento: LancamentoLido; sentido: "entrada" | "saida"; valor: number };

export type Problema = { lancamento: LancamentoLido; motivo: string };

export type Classificacao = {
  movimentos: Movimento[];
  transferencias: Transferencia[];
  /** Impedem a gravação: o script para e lista. */
  problemas: Problema[];
  /** Sem conta: ficam de fora, listados, para alguém classificar (decisão de 2026-12-09). */
  semConta: LancamentoLido[];
  /** Não impedem: a forma de pagamento fica em branco e o texto original vai para a descrição. */
  formasNaoReconhecidas: { lancamento: LancamentoLido; texto: string }[];
};

/**
 * Cada linha do livro caixa vira movimento, transferência ou problema.
 *
 * - Sem conta e falando em aplicação, resgate ou saque → transferência.
 * - Sem conta e sem isso → `semConta`: fica de fora, listado (não se chuta a conta).
 * - Conta fora do plano unificado (ex.: Frete BICA-SGF, enquanto não se
 *   decide para onde vai — docs/06) → problema, a menos que `destinoDaConta`
 *   diga a subconta.
 * - Entrada numa conta de despesa (ou saída numa de receita) → problema: o
 *   painel somaria do lado errado, e o valor no banco é sempre positivo.
 */
export function classificarLancamentos(
  lancamentos: readonly LancamentoLido[],
  plano: Pick<PlanoUnificado, "contas" | "chavePorTexto">,
  destinoDaConta: ReadonlyMap<string, string> = new Map(),
  /** Linhas sem conta que também são transferência, por decisão (ex.: "Caixa", empréstimo). */
  tambemTransferencia: (l: LancamentoLido) => boolean = () => false,
): Classificacao {
  const naturezaPorSubconta = new Map<string, Natureza>();
  for (const c of plano.contas) for (const s of c.subcontas) naturezaPorSubconta.set(s.chave, c.natureza);

  const c: Classificacao = { movimentos: [], transferencias: [], problemas: [], semConta: [], formasNaoReconhecidas: [] };

  for (const l of lancamentos) {
    if (l.entrada !== null && l.saida !== null) {
      c.problemas.push({ lancamento: l, motivo: "entrada e saída na mesma linha" });
      continue;
    }
    const valor = (l.entrada ?? l.saida)!;
    if (valor < 0) {
      c.problemas.push({ lancamento: l, motivo: "valor negativo" });
      continue;
    }

    if (!l.conta) {
      if (ehTransferencia(l) || tambemTransferencia(l)) c.transferencias.push({ lancamento: l, sentido: l.entrada !== null ? "entrada" : "saida", valor });
      else c.semConta.push(l);
      continue;
    }

    const conta = lerConta(l.conta);
    const chave =
      plano.chavePorTexto.get(chaveDoTexto(l.conta, l.subconta)) ?? destinoDaConta.get(comparavel(l.conta)) ?? null;
    if (!chave || !conta) {
      c.problemas.push({
        lancamento: l,
        motivo: conta && !conta.propriedade ? `conta fora do plano: ${l.conta}` : `conta/subconta fora do plano: ${l.conta} › ${l.subconta || "(vazia)"}`,
      });
      continue;
    }
    const natureza = naturezaPorSubconta.get(chave);
    if (!natureza) {
      c.problemas.push({ lancamento: l, motivo: `subconta de destino desconhecida: ${chave}` });
      continue;
    }
    if ((natureza === "despesa") !== (l.saida !== null)) {
      c.problemas.push({
        lancamento: l,
        motivo: l.saida !== null ? `saída numa conta de receita: ${l.conta}` : `entrada numa conta de despesa: ${l.conta}`,
      });
      continue;
    }

    const forma = l.forma ? formaDaPlanilha(l.forma) : null;
    if (l.forma && !forma) c.formasNaoReconhecidas.push({ lancamento: l, texto: l.forma });

    c.movimentos.push({
      lancamento: l,
      chaveDaSubconta: chave,
      natureza,
      // O frete entre propriedades (sem sufixo) não tem propriedade; quem decide o destino decide isso também.
      propriedade: conta.propriedade ?? "",
      valor,
      forma,
    });
  }
  return c;
}

/** Em centavos inteiros, para a conferência não errar na casa decimal. */
export type Totais = {
  entradasBrutas: number;
  saidasBrutas: number;
  transferenciasEntrada: number;
  transferenciasSaida: number;
  entradasLimpas: number;
  saidasLimpas: number;
  resultadoLimpo: number;
};

const centavos = (v: number) => Math.round(v * 100);

/** A conta da conferência obrigatória do prompt 3, sobre as colunas da planilha. */
export function totaisDaPlanilha(lancamentos: readonly LancamentoLido[]): Totais {
  let entradas = 0;
  let saidas = 0;
  let tEntrada = 0;
  let tSaida = 0;
  for (const l of lancamentos) {
    const e = centavos(l.entrada ?? 0);
    const s = centavos(l.saida ?? 0);
    entradas += e;
    saidas += s;
    if (ehTransferencia(l)) {
      tEntrada += e;
      tSaida += s;
    }
  }
  return {
    entradasBrutas: entradas,
    saidasBrutas: saidas,
    transferenciasEntrada: tEntrada,
    transferenciasSaida: tSaida,
    entradasLimpas: entradas - tEntrada,
    saidasLimpas: saidas - tSaida,
    resultadoLimpo: entradas - tEntrada - (saidas - tSaida),
  };
}

// ---------------------------------------------------------------------
// Completar o plano com o que o livro caixa usa (decisão de 2026-12-09)
// ---------------------------------------------------------------------

export type VindaDoLivro = { conta: string; subconta: string; contaNova: boolean; natureza: Natureza; lancamentos: number };

/**
 * A aba "Plano de Contas" pode estar atrás do que o livro caixa usa (subconta
 * renomeada, conta nova). Decisão do gestor (2026-12-09): o que o livro usa e
 * o plano não tem ENTRA no plano — sob a conta de mesmo nome, ou como conta
 * nova — e volta listado no relatório. A natureza da conta nova vem da coluna
 * do lançamento (saída → despesa, entrada → receita).
 *
 * Contas sem propriedade no nome (o frete entre propriedades) não entram por
 * aqui: têm destino próprio (`destinoDaConta` em `classificarLancamentos`).
 */
export function completarComOLivro(
  plano: PlanoUnificado,
  lancamentos: readonly LancamentoLido[],
): { plano: PlanoUnificado; vindas: VindaDoLivro[] } {
  const contas = plano.contas.map((c) => ({ ...c, subcontas: c.subcontas.map((s) => ({ ...s, lados: [...s.lados] })), lados: [...c.lados] }));
  const chavePorTexto = new Map(plano.chavePorTexto);
  const vindas = new Map<string, VindaDoLivro>();

  for (const l of lancamentos) {
    // Contra o plano ORIGINAL: a segunda linha da mesma subconta nova também conta na lista.
    if (!l.conta || plano.chavePorTexto.has(chaveDoTexto(l.conta, l.subconta))) continue;
    const conta = lerConta(l.conta);
    const sub = lerSubconta(l.subconta);
    if (!conta || !conta.propriedade || !sub) continue; // fica como problema na classificação
    const natureza: Natureza = l.saida !== null ? "despesa" : "receita";
    const chaveConta = `${natureza === "receita" ? "r" : "d"}_${slug(conta.nome)}`;

    let unificada = contas.find((c) => c.chave === chaveConta);
    const contaNova = !unificada;
    if (!unificada) {
      unificada = { chave: chaveConta, nome: conta.nome, natureza, lados: [conta.propriedade], subcontas: [] };
      contas.push(unificada);
    }
    if (!unificada.lados.includes(conta.propriedade)) unificada.lados.push(conta.propriedade);

    const chaveSub = `${unificada.chave}.${slug(sub.nome)}`;
    let subconta = unificada.subcontas.find((s) => s.chave === chaveSub);
    if (!subconta) {
      subconta = { chave: chaveSub, nome: sub.nome, lados: [] };
      unificada.subcontas.push(subconta);
    }
    if (!subconta.lados.includes(conta.propriedade)) subconta.lados.push(conta.propriedade);
    chavePorTexto.set(chaveDoTexto(l.conta, l.subconta), chaveSub);

    const marca = chaveSub;
    const vinda = vindas.get(marca) ?? { conta: unificada.nome, subconta: sub.nome, contaNova, natureza, lancamentos: 0 };
    vinda.lancamentos += 1;
    vindas.set(marca, vinda);
  }

  // Natureza da conta que já existia vence; a classificação acusa lançamento do lado errado.
  return { plano: { ...plano, contas, chavePorTexto }, vindas: [...vindas.values()] };
}

/** Acrescenta uma subconta (ex.: o frete entre propriedades) a uma conta que já existe. */
export function comSubconta(plano: PlanoUnificado, chaveDaConta: string, nome: string): { plano: PlanoUnificado; chave: string } {
  const chave = `${chaveDaConta}.${slug(nome)}`;
  const contas = plano.contas.map((c) =>
    c.chave !== chaveDaConta || c.subcontas.some((s) => s.chave === chave)
      ? c
      : { ...c, subcontas: [...c.subcontas, { chave, nome, lados: [...c.lados] }] },
  );
  if (!contas.some((c) => c.chave === chaveDaConta)) throw new Error(`conta ${chaveDaConta} não existe no plano`);
  return { plano: { ...plano, contas }, chave };
}

/**
 * Identidade de uma linha importada: o conteúdo, mais a ordem entre linhas
 * idênticas (dois pagamentos iguais no mesmo dia são dois lançamentos). Não
 * depende do número da linha: inserir uma linha no meio da aba não duplica.
 */
export function chavesDeImportacao(lancamentos: readonly LancamentoLido[]): string[] {
  const vistas = new Map<string, number>();
  return lancamentos.map((l) => {
    const conteudo = [l.data, comparavel(l.fornecedor), comparavel(l.referente), comparavel(l.conta), comparavel(l.subconta), comparavel(l.caixa), l.entrada ?? "", l.saida ?? ""].join("|");
    const ordem = (vistas.get(conteudo) ?? 0) + 1;
    vistas.set(conteudo, ordem);
    return `${conteudo}#${ordem}`;
  });
}
