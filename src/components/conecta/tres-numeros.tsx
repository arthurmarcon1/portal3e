import { classeDoResultado } from "@/components/conecta/balanco-do-mes";
import type { NumeroComFrase } from "@/features/empresa/entrada";
import { formatarReais } from "@/features/financeiro/painel";
import { cn } from "@/lib/utils";

/**
 * Entrou, saiu e resultado, cada número com a frase que diz o que ele é
 * (pedido de 2026-12-18: "nada de número solto"). O último é o resultado,
 * em vermelho quando negativo — o sinal e a frase dizem o mesmo sem a cor.
 */
export function TresNumeros({ numeros }: { numeros: NumeroComFrase[] }) {
  return (
    <dl className="grid gap-4 md:grid-cols-3">
      {numeros.map((n, i) => (
        <div key={n.rotulo} className="superficie p-4">
          <dt className="text-sm text-texto-suave">{n.rotulo}</dt>
          <dd className={cn("mt-1 text-2xl font-semibold tabular-nums", i === numeros.length - 1 && classeDoResultado(n.valor))}>
            {formatarReais(n.valor)}
          </dd>
          <dd className="mt-1 text-sm text-texto-suave">{n.frase}</dd>
        </div>
      ))}
    </dl>
  );
}
