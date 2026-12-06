import Link from "next/link";
import type { LucideIcon } from "lucide-react";

import { IconeEmQuadro, type Tom } from "@/components/icone-em-quadro";
import { cn } from "@/lib/utils";

/**
 * Cartão de número (docs/04, "Cartão de painel"): rótulo pequeno, valor
 * grande, uma linha de contexto e o ícone em quadro no canto. Com `href`, o
 * cartão inteiro leva à tela que ele conta.
 */
export function CartaoNumero({
  rotulo,
  valor,
  nota,
  icone,
  tom,
  href,
  classeDoValor,
}: {
  rotulo: string;
  valor: string;
  nota?: string;
  icone: LucideIcon;
  tom: Tom;
  href?: string;
  /** Cor do número, quando ela diz algo (ex.: resultado negativo em `text-erro`). */
  classeDoValor?: string;
}) {
  const corpo = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium">{rotulo}</p>
        <IconeEmQuadro icone={icone} tom={tom} />
      </div>
      <p className={cn("mt-2 text-[28px] font-semibold leading-tight tracking-tight tabular-nums", classeDoValor)}>{valor}</p>
      {nota ? <p className="mt-2 text-sm text-texto-suave">{nota}</p> : null}
    </>
  );
  if (!href) return <div className="superficie p-5">{corpo}</div>;
  return (
    <Link href={href} className="superficie block p-5 hover:bg-fundo-hover">
      {corpo}
    </Link>
  );
}
