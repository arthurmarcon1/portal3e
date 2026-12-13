/**
 * Contas dos lançamentos do Conecta vistos de fora — pela empresa que opera o
 * contrato e pelo produtor. Puro, sem banco: o que chega aqui já veio
 * recortado por `lancamentos_conecta_do_escopo()` (0033), que só devolve
 * lançamento conferido, das propriedades do escopo.
 */

export type LancamentoDoEscopo = {
  lancamento_id: string;
  contrato_id: string;
  contrato_numero: string;
  unidade_id: string | null;
  unidade_nome: string | null;
  rubrica: string;
  /** Chave estável da rubrica (`folha_salarios`…): é por ela que a folha se agrupa, não pelo nome. */
  rubrica_chave: string;
  descricao: string;
  valor: number;
  /** 1º dia do mês, `YYYY-MM-01`. */
  competencia: string;
  lancado_em: string;
  /** De quem é o custo (0037). O produtor só recebe `propriedade`. */
  custo_de: CustoDe;
  /** Quem teve o custo (ex.: quem fez a visita), quando informado. */
  responsavel: string | null;
  /** Da rubrica (0038): receita entra, despesa sai. Os painéis nunca somam as duas. */
  natureza: Natureza;
  /**
   * Plano em dois níveis (0042): `rubrica` é a CONTA, e aqui vem a subconta
   * quando o lançamento está numa. Nulo nas rubricas sem subconta.
   */
  subconta: string | null;
};

export type CustoDe = "propriedade" | "empresa";
export type Natureza = "receita" | "despesa";

/** Os campos que a função devolve — e só eles. O teste de integração compara com isto. */
export const CAMPOS_DO_LANCAMENTO = [
  "lancamento_id",
  "contrato_id",
  "contrato_numero",
  "unidade_id",
  "unidade_nome",
  "rubrica",
  "rubrica_chave",
  "descricao",
  "valor",
  "competencia",
  "lancado_em",
  "custo_de",
  "responsavel",
  "natureza",
  "subconta",
] as const satisfies readonly (keyof LancamentoDoEscopo)[];

export type TotalPorRubrica = { rubrica: string; total: number; lancamentos: number };

/** Soma por rubrica, da maior para a menor. */
export function totaisPorRubrica(lancamentos: readonly LancamentoDoEscopo[]): TotalPorRubrica[] {
  const mapa = new Map<string, TotalPorRubrica>();
  for (const l of lancamentos) {
    const atual = mapa.get(l.rubrica) ?? { rubrica: l.rubrica, total: 0, lancamentos: 0 };
    atual.total = somar(atual.total, l.valor);
    atual.lancamentos += 1;
    mapa.set(l.rubrica, atual);
  }
  return [...mapa.values()].sort((a, b) => b.total - a.total || a.rubrica.localeCompare(b.rubrica, "pt-BR"));
}

/** Quantas rubricas um gráfico mostra antes de juntar o resto em "Outras". */
export const RUBRICAS_NO_GRAFICO = 8;

/**
 * As `quantas` maiores e o resto somado — 32 rubricas numa rosca não se leem.
 * `outras` é nulo quando não sobra nada (nunca uma fatia "Outras" de uma só:
 * nesse caso ela aparece com o próprio nome).
 */
export function principaisEOutras(
  rubricas: readonly TotalPorRubrica[],
  quantas = RUBRICAS_NO_GRAFICO,
): { principais: TotalPorRubrica[]; outras: (TotalPorRubrica & { rubricas: number }) | null } {
  if (rubricas.length <= quantas + 1) return { principais: [...rubricas], outras: null };
  const resto = rubricas.slice(quantas);
  return {
    principais: rubricas.slice(0, quantas),
    outras: {
      rubrica: "Outras",
      total: resto.reduce((s, r) => somar(s, r.total), 0),
      lancamentos: resto.reduce((s, r) => s + r.lancamentos, 0),
      rubricas: resto.length,
    },
  };
}

export type TotalPorMes = { competencia: string; total: number };

/** Soma por competência, do mês mais recente para o mais antigo. */
export function totaisPorMes(lancamentos: readonly LancamentoDoEscopo[]): TotalPorMes[] {
  const mapa = new Map<string, number>();
  for (const l of lancamentos) mapa.set(l.competencia, somar(mapa.get(l.competencia) ?? 0, l.valor));
  return [...mapa]
    .map(([competencia, total]) => ({ competencia, total }))
    .sort((a, b) => b.competencia.localeCompare(a.competencia));
}

/**
 * O mês que a tela abre: o mais recente COM lançamento — nunca o mês corrente.
 * Planilha que vai até novembro, aberta em dezembro, mostraria tudo zerado.
 */
export function mesMaisRecente(lancamentos: readonly LancamentoDoEscopo[]): string | undefined {
  return competencias(lancamentos)[0];
}

/** Competências presentes, da mais recente para a mais antiga. */
export function competencias(lancamentos: readonly LancamentoDoEscopo[]): string[] {
  return [...new Set(lancamentos.map((l) => l.competencia))].sort((a, b) => b.localeCompare(a));
}

export function doMes(lancamentos: readonly LancamentoDoEscopo[], competencia: string | null): LancamentoDoEscopo[] {
  return competencia ? lancamentos.filter((l) => l.competencia === competencia) : [...lancamentos];
}

export function total(lancamentos: readonly LancamentoDoEscopo[]): number {
  return lancamentos.reduce((soma, l) => somar(soma, l.valor), 0);
}

/** O que entrou (venda de gado, de grãos…): rubrica de natureza receita. */
export const entradas = (lancamentos: readonly LancamentoDoEscopo[]) =>
  lancamentos.filter((l) => l.natureza === "receita");

/** O que saiu: rubrica de natureza despesa. */
export const saidas = (lancamentos: readonly LancamentoDoEscopo[]) =>
  lancamentos.filter((l) => l.natureza === "despesa");

export type Balanco = { entradas: number; saidas: number; resultado: number };

/** Entradas, saídas e o resultado (entradas − saídas). Nunca a soma das duas. */
export function balanco(lancamentos: readonly LancamentoDoEscopo[]): Balanco {
  const e = total(entradas(lancamentos));
  const s = total(saidas(lancamentos));
  return { entradas: e, saidas: s, resultado: somar(e, -s) };
}

/** Lançamentos por página na lista do mês (um mês da Bica passa de 80). */
export const POR_PAGINA = 25;

/**
 * Uma página da lista. Página fora do intervalo (URL velha, filtro trocado)
 * cai na última que existe — nunca numa página vazia.
 */
export function paginar<T>(itens: readonly T[], pedida: number | undefined, tamanho = POR_PAGINA) {
  const paginas = Math.max(1, Math.ceil(itens.length / tamanho));
  const pagina = Math.min(Math.max(1, Math.floor(pedida ?? 1) || 1), paginas);
  const inicio = (pagina - 1) * tamanho;
  return { itens: itens.slice(inicio, inicio + tamanho), pagina, paginas, de: itens.length ? inicio + 1 : 0, ate: Math.min(inicio + tamanho, itens.length) };
}

/** "2026-11-01" → "nov/26". */
export function rotuloCurtoDoMes(competencia: string): string {
  const [ano, mes] = competencia.split("-");
  const nome = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][Number(mes) - 1];
  return `${nome}/${ano.slice(2)}`;
}

/** "2026-11-01" → "novembro de 2026". */
export function rotuloDoMes(competencia: string): string {
  const [ano, mes] = competencia.split("-").map(Number);
  const nome = new Date(Date.UTC(ano, mes - 1, 1)).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  return `${nome} de ${ano}`;
}

// Centavos inteiros: somar 0,1 + 0,2 em ponto flutuante dá 0,30000000000000004.
function somar(a: number, b: number): number {
  return Math.round(a * 100 + b * 100) / 100;
}
