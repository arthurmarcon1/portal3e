import type { LucideIcon } from "lucide-react";

import { IconeEmQuadro, type Tom } from "@/components/icone-em-quadro";

/** Cabeçalho de card: título pequeno, subtítulo, ícone no canto — o desenho dos cartões do painel. */
export function CabecalhoDeCard({
  id,
  titulo,
  subtitulo,
  icone,
  tom,
  children,
}: {
  id: string;
  titulo: string;
  subtitulo?: string;
  icone?: LucideIcon;
  tom?: Tom;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h3 id={id} className="text-sm font-medium">
          {titulo}
        </h3>
        {subtitulo ? <p className="mt-0.5 text-sm text-texto-suave">{subtitulo}</p> : null}
        {children}
      </div>
      {icone && tom ? <IconeEmQuadro icone={icone} tom={tom} /> : null}
    </div>
  );
}
