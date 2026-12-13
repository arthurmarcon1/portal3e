import { ArrowDownLeft, ArrowUpRight, Scale } from "lucide-react";

import { BarraProgresso } from "@/components/barra-progresso";
import { CartaoNumero } from "@/components/cartao-numero";
import {
  balanco,
  principaisEOutras,
  rotuloDoMes,
  total,
  totaisPorRubrica,
  type LancamentoDoEscopo,
} from "@/features/alimentacoes/resumo";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/**
 * Entrada e saída do Conecta, separadas (0038): venda de gado não soma com
 * combustível. Quem diz o que é cada lançamento é a natureza da RUBRICA, que
 * já chega em `LancamentoDoEscopo` — nada de lista fixa aqui.
 */

/** A frase do resultado, escrita — o sentido não depende só da cor. */
export function notaDoResultado(resultado: number): string {
  if (resultado > 0) return "entrou mais do que saiu";
  if (resultado < 0) return "saiu mais do que entrou";
  return "entrou o mesmo que saiu";
}

/** Resultado negativo em vermelho; positivo e zero na cor normal do texto. */
export const classeDoResultado = (resultado: number) => (resultado < 0 ? "text-erro" : undefined);

/** Três cartões do mês: Entradas, Saídas e Resultado. Vão dentro da grade de cartões da página. */
export function CartoesDoBalanco({
  lancamentos,
  mes,
  href,
}: {
  /** Os lançamentos do mês. */
  lancamentos: readonly LancamentoDoEscopo[];
  mes: string | undefined;
  href: string;
}) {
  const b = balanco(lancamentos);
  const quando = mes ? rotuloDoMes(mes) : "Nenhum lançamento ainda";
  return (
    <>
      <CartaoNumero rotulo="Entradas" valor={formatarReais(b.entradas)} nota={quando} icone={ArrowDownLeft} tom="verde" href={href} />
      <CartaoNumero rotulo="Saídas" valor={formatarReais(b.saidas)} nota={quando} icone={ArrowUpRight} tom="ambar" href={href} />
      <CartaoNumero
        rotulo="Resultado"
        valor={formatarReais(b.resultado)}
        nota={mes ? notaDoResultado(b.resultado) : quando}
        icone={Scale}
        tom={b.resultado < 0 ? "vermelho" : "cinza"}
        // Negativo em vermelho; o sinal "−" e a nota escrita dizem o mesmo sem depender da cor.
        classeDoValor={classeDoResultado(b.resultado)}
        href={href}
      />
    </>
  );
}

/**
 * Lista por rubrica com a parte de cada uma no total — só de UMA natureza
 * (quem chama passa `entradas(...)` ou `saidas(...)`).
 */
export function PorRubrica({
  lancamentos,
  titulo,
  vazio,
  className,
  comoSecao = true,
}: {
  lancamentos: readonly LancamentoDoEscopo[];
  titulo: string;
  vazio: string;
  className?: string;
  /** Na tela do cliente o título fica fora do cartão; no painel de lançamentos, dentro. */
  comoSecao?: boolean;
}) {
  const soma = total(lancamentos);
  // As 8 maiores e o resto em "Outras": com o plano de 32 contas, a lista
  // inteira empurra o resto da tela para baixo.
  const { principais, outras } = principaisEOutras(totaisPorRubrica(lancamentos));
  const rubricas = outras ? [...principais, { ...outras, rubrica: `Outras (${outras.rubricas} contas)` }] : principais;
  const lista =
    rubricas.length === 0 ? (
      <p className="text-sm text-texto-suave">{vazio}</p>
    ) : (
      <ul className="grid gap-3">
        {rubricas.map((r) => (
          <li key={r.rubrica} className="grid gap-1">
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{r.rubrica}</span>
              <span className="tabular-nums">{formatarReais(r.total)}</span>
            </span>
            <BarraProgresso parte={r.total} total={soma} rotulo={`${r.rubrica}: parte de ${titulo.toLowerCase()}`} />
          </li>
        ))}
      </ul>
    );

  if (!comoSecao) {
    return (
      <section className={cn("superficie p-5", className)}>
        <h2 className="flex items-baseline justify-between gap-3 text-base font-semibold">
          <span>{titulo}</span>
          <span className="text-sm font-normal text-texto-suave tabular-nums">{formatarReais(soma)}</span>
        </h2>
        <div className="mt-3">{lista}</div>
      </section>
    );
  }
  return (
    <section className={className}>
      <h2 className="flex items-baseline justify-between gap-3 text-lg">
        <span>{titulo}</span>
        <span className="text-sm text-texto-suave tabular-nums">{formatarReais(soma)}</span>
      </h2>
      <div className="superficie mt-3 p-5">{lista}</div>
    </section>
  );
}
