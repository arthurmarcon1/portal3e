import { cn } from "@/lib/utils";

/**
 * Rosca de partes de um todo, com o número no centro e a legenda ao lado
 * (docs/04: cor nunca sozinha — toda fatia tem rótulo e valor escritos). Sem
 * animação, sem gradiente. Fatias separadas por uma folga, para a divisa não
 * depender só da cor.
 */

export type Fatia = { chave: string; rotulo: string; valor: number; cor: string; destaque?: string };

// Anel mais fino e rosca maior que antes: o furo do meio tem de caber
// "R$ 137,3 mil" sem o anel cortar o texto (teste de 2026-12-06).
const RAIO = 48;
const ESPESSURA = 14;
const CIRCUNFERENCIA = 2 * Math.PI * RAIO;
const FOLGA = 1.5;

export function Rosca({
  fatias,
  centro,
  legendaCentro,
  rotuloAcessivel,
  formatar = (v) => String(v),
}: {
  fatias: Fatia[];
  centro: string;
  legendaCentro: string;
  rotuloAcessivel: string;
  formatar?: (valor: number) => string;
}) {
  const total = Math.max(fatias.reduce((s, f) => s + Math.max(f.valor, 0), 0), 1);
  const desenhadas = fatias
    .filter((f) => f.valor > 0)
    .reduce<Array<Fatia & { comprimento: number; inicio: number }>>((lista, f) => {
      const anterior = lista.at(-1);
      const inicio = anterior ? anterior.inicio + anterior.comprimento : 0;
      return [...lista, { ...f, comprimento: (f.valor / total) * CIRCUNFERENCIA, inicio }];
    }, []);
  const umaSo = desenhadas.length === 1;

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-5">
      <div className="relative mx-auto size-44 shrink-0 sm:mx-0">
        <svg viewBox="0 0 120 120" role="img" aria-label={rotuloAcessivel} className="size-full -rotate-90">
          <circle cx="60" cy="60" r={RAIO} fill="none" stroke="var(--fundo-alt)" strokeWidth={ESPESSURA} />
          {desenhadas.map((f) => (
            <circle
              key={f.chave}
              cx="60"
              cy="60"
              r={RAIO}
              fill="none"
              stroke={f.cor}
              strokeWidth={ESPESSURA}
              strokeDasharray={umaSo ? undefined : `${Math.max(f.comprimento - FOLGA, 0.5)} ${CIRCUNFERENCIA}`}
              strokeDashoffset={umaSo ? undefined : -f.inicio}
            />
          ))}
        </svg>
        {/* O furo tem ~120 px: número curto em fonte grande, valor longo encolhe. */}
        <div aria-hidden className="absolute inset-0 grid place-content-center px-6 text-center">
          <span
            className={cn(
              "leading-tight font-semibold tracking-tight whitespace-nowrap tabular-nums",
              centro.length <= 6 ? "text-2xl" : centro.length <= 9 ? "text-lg" : "text-base",
            )}
          >
            {centro}
          </span>
          <span className="text-xs text-texto-suave">{legendaCentro}</span>
        </div>
      </div>
      {/* A legenda encolhe até a largura do card (min-w-0 + basis): o rótulo
          quebra linha, o valor nunca — senão o número vaza para fora do card. */}
      <ul className="grid min-w-0 flex-1 basis-52 gap-2.5 text-sm">
        {fatias.map((f) => (
          <li key={f.chave} className="flex items-start gap-2.5">
            <span aria-hidden className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: f.cor }} />
            <span className="min-w-0 flex-1 text-texto-suave">{f.rotulo}</span>
            <span className={cn("shrink-0 font-semibold whitespace-nowrap tabular-nums", f.destaque)}>{formatar(f.valor)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
