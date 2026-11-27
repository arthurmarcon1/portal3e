"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

export type LinkDaArea = { href: string; rotulo: string };

/**
 * Abas das áreas enxutas (empresa, cliente, funcionário): poucos destinos,
 * sempre à vista, sem menu lateral. Quem decide quais aparecem é o layout,
 * pela permissão — isto só desenha. A primeira aba é o início da área e só
 * fica ativa nela mesma; as outras, em qualquer subpágina.
 */
export function NavArea({ links }: { links: readonly LinkDaArea[] }) {
  const caminho = usePathname();
  if (links.length < 2) return null;

  return (
    <nav aria-label="Seções" className="border-b border-borda bg-fundo">
      <ul className="mx-auto flex w-full max-w-6xl gap-1 overflow-x-auto px-4">
        {links.map((l, i) => {
          const ativo = i === 0 ? caminho === l.href : caminho === l.href || caminho.startsWith(`${l.href}/`);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={ativo ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm",
                  ativo ? "border-texto font-medium text-texto" : "border-transparent text-texto-suave hover:text-texto",
                )}
              >
                {l.rotulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
