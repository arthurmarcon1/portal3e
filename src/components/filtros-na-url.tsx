"use client";

import { Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { cn } from "@/lib/utils";

type Opcao = { id: string; nome: string };
export type FiltroDeLista = {
  nome: string;
  rotulo: string;
  valor: string;
  /** Texto da opção que não filtra. Sem ele, sempre há uma escolhida. */
  todos?: string;
  grupos: { titulo?: string; opcoes: Opcao[] }[];
};

/**
 * Filtros que moram na URL: o recorte vai no link, volta com o "voltar" do
 * navegador e quem filtra é o servidor. Mudar qualquer um volta à página 1.
 */
export function FiltrosNaUrl({
  base,
  fixos = {},
  listas = [],
  busca,
  rotuloDaBusca = "Procurar",
  placeholder,
}: {
  base: string;
  /** Parâmetros que não são filtro desta barra (a aba, por exemplo) e têm de continuar. */
  fixos?: Record<string, string | undefined>;
  listas?: FiltroDeLista[];
  busca?: string;
  rotuloDaBusca?: string;
  placeholder?: string;
}) {
  const id = useId();
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [texto, setTexto] = useState(busca ?? "");
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(espera.current), []);

  function ir(mudanca: Record<string, string>) {
    clearTimeout(espera.current);
    const tudo: Record<string, string | undefined> = {
      ...fixos,
      ...Object.fromEntries(listas.map((l) => [l.nome, l.valor])),
      ...(busca === undefined ? {} : { busca: texto }),
      ...mudanca,
    };
    const p = new URLSearchParams(Object.entries(tudo).filter((e): e is [string, string] => Boolean(e[1]?.trim())));
    iniciar(() => router.push(p.size ? `${base}?${p}` : base, { scroll: false }));
  }

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        ir({});
      }}
      aria-busy={pendente}
      className={cn("superficie mb-4 flex flex-wrap items-end gap-3 p-3 transition-opacity", pendente && "opacity-70")}
    >
      {listas.map((l) => (
        <label key={l.nome} className="grid min-w-0 flex-1 basis-44 gap-1 text-xs text-texto-suave">
          {l.rotulo}
          <select
            value={l.valor}
            onChange={(e) => ir({ [l.nome]: e.target.value })}
            className="h-11 w-full min-w-0 rounded-md border border-borda-campo bg-fundo px-3 text-sm text-texto outline-none focus-visible:ring-2 focus-visible:ring-acao"
          >
            {l.todos ? <option value="">{l.todos}</option> : null}
            {l.grupos.map((g, i) => {
              const opcoes = g.opcoes.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nome}
                </option>
              ));
              return g.titulo ? (
                <optgroup key={i} label={g.titulo}>
                  {opcoes}
                </optgroup>
              ) : (
                opcoes
              );
            })}
          </select>
        </label>
      ))}
      {busca === undefined ? null : (
        <div className="grid min-w-0 flex-[2] basis-60 gap-1 text-xs text-texto-suave">
          <label htmlFor={id}>{rotuloDaBusca}</label>
          <div className="relative">
            <Search aria-hidden strokeWidth={1.5} className="pointer-events-none absolute top-3.5 left-3 size-4" />
            <input
              id={id}
              value={texto}
              placeholder={placeholder}
              autoComplete="off"
              maxLength={80}
              onChange={(e) => {
                const v = e.target.value;
                setTexto(v);
                clearTimeout(espera.current);
                espera.current = setTimeout(() => ir({ busca: v }), 450);
              }}
              className="h-11 w-full rounded-md border border-borda-campo bg-fundo px-9 text-sm text-texto outline-none focus-visible:ring-2 focus-visible:ring-acao"
            />
            {texto ? (
              <button
                type="button"
                aria-label="Limpar a busca"
                onClick={() => {
                  setTexto("");
                  ir({ busca: "" });
                }}
                className="absolute top-0 right-0 grid size-11 place-content-center hover:text-texto"
              >
                <X aria-hidden strokeWidth={1.5} className="size-4" />
              </button>
            ) : null}
          </div>
        </div>
      )}
    </form>
  );
}
