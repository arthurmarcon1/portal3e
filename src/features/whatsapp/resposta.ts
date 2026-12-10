import { formatarReais, mesPorExtenso } from "@/features/financeiro/painel";

/**
 * O que o Conecta responde no WhatsApp. Curto, em português de conversa, e
 * sempre dizendo o que acontece em seguida (docs/04, "Dizer o que vai
 * acontecer"). Nunca diz o que a IA "lançou": quem lança é a equipe.
 */

export const RESPOSTAS = {
  numeroDesconhecido:
    "Não encontrei este número no Portal 3e. Peça à equipe da 3e para cadastrar este telefone no seu acesso e mande de novo.",
  naoLiberado:
    "O Conecta ainda está em teste e este número não está liberado para enviar. Fale com a equipe da 3e.",
  tipoDeUsuario: "Este canal é para os lançamentos do produtor. Fale com a equipe da 3e.",
  semContrato: "Seu acesso não está ligado a nenhum contrato ativo. Fale com a equipe da 3e.",
  variosContratos:
    "Seu acesso está ligado a mais de um contrato e eu não sei em qual lançar. Fale com a equipe da 3e para separar.",
  oQueMandar:
    "Mande um áudio contando o gasto ou a venda, a foto da nota ou o PDF dela. Na legenda, pode escrever o que é. Planilha não entra por aqui: mande para a equipe da 3e.",
  arquivoInvalido: "Não consegui abrir esse arquivo. Mande de novo como áudio do WhatsApp, foto ou PDF.",
  arquivoGrande: "Esse arquivo passa de 7 MB e não cabe. Mande um áudio mais curto, uma foto menor ou o PDF em partes.",
  falha: "Tive um problema para guardar o que você mandou. Mande de novo daqui a alguns minutos.",
} as const;

export type Entendido = {
  rubrica: string | null;
  unidade: string | null;
  valor: number | null;
  competencia: string | null;
};

const ROTULO_FALTOU: Record<keyof Entendido, string> = {
  rubrica: "o tipo do gasto",
  unidade: "a propriedade",
  valor: "o valor",
  competencia: "o mês",
};

/**
 * Recebido e guardado. Repete o que foi entendido para o produtor corrigir
 * na hora se estiver errado, e diz o que faltou.
 */
export function respostaDeRecebido(tipo: "audio" | "imagem" | "documento", entendido: Entendido | null): string {
  const oQue = tipo === "audio" ? "seu áudio" : tipo === "documento" ? "seu PDF" : "sua foto";
  if (!entendido) {
    return `Recebi ${oQue} e guardei. A equipe da 3e vai ${tipo === "audio" ? "ouvir" : "ver"} e conferir antes de lançar.`;
  }

  const partes = [
    entendido.rubrica,
    entendido.valor !== null ? formatarReais(entendido.valor) : null,
    entendido.unidade,
    entendido.competencia ? mesPorExtenso(entendido.competencia) : null,
  ].filter(Boolean);
  const faltou = (Object.keys(ROTULO_FALTOU) as (keyof Entendido)[])
    .filter((k) => entendido[k] === null)
    .map((k) => ROTULO_FALTOU[k]);

  const linhas = [`Recebi ${oQue}.`];
  if (partes.length) linhas.push(`Entendi: ${partes.join(" · ")}.`);
  if (faltou.length) linhas.push(`Não entendi ${juntar(faltou)} — a equipe completa na conferência.`);
  linhas.push("A equipe da 3e confere antes de lançar.");
  return linhas.join("\n");
}

function juntar(itens: string[]): string {
  return itens.length <= 1 ? (itens[0] ?? "") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}
