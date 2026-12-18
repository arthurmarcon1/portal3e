"use client";

import { Check, ChevronsUpDown } from "lucide-react";
import { useId, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/utils";

type Opcao = { id: string; nome: string };

const normalizar = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Escolher numa lista longa digitando — o plano de contas tem mais de cem
 * linhas, e rolar um select até achar é o que fazia desistir.
 *
 * Padrão combobox da ARIA: setas, Enter, Esc. Cada palavra digitada tem de
 * aparecer no nome, em qualquer ordem e sem acento. O valor vai no form pelo
 * campo escondido `name`.
 */
export function CampoBusca({
  rotulo,
  name,
  opcoes,
  valor,
  aoMudar,
  placeholder = "Digite para procurar…",
  vazio,
  dica,
}: {
  rotulo: string;
  name?: string;
  opcoes: readonly Opcao[];
  valor: string;
  aoMudar: (id: string) => void;
  placeholder?: string;
  /** Texto da opção "nenhuma". Sem ele, a escolha é obrigatória e não aparece. */
  vazio?: string;
  dica?: React.ReactNode;
}) {
  const id = useId();
  const [texto, setTexto] = useState<string | null>(null);
  const [ativo, setAtivo] = useState(0);
  const lista = useRef<HTMLUListElement>(null);
  const aberto = texto !== null;
  const escolhida = opcoes.find((o) => o.id === valor);

  const filtradas = useMemo(() => {
    const palavras = normalizar(texto ?? "").split(/\s+/).filter(Boolean);
    const achadas = palavras.length ? opcoes.filter((o) => palavras.every((p) => normalizar(o.nome).includes(p))) : opcoes;
    return vazio && palavras.length === 0 ? [{ id: "", nome: vazio }, ...achadas] : achadas;
  }, [opcoes, texto, vazio]);

  function escolher(o: Opcao | undefined) {
    if (o) aoMudar(o.id);
    setTexto(null);
  }
  function mover(para: number) {
    const n = Math.max(0, Math.min(filtradas.length - 1, para));
    setAtivo(n);
    lista.current?.children[n]?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className="grid content-start gap-1.5 text-sm">
      <label htmlFor={id} className="font-medium">
        {rotulo}
      </label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={aberto}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={aberto && filtradas[ativo] ? `${id}-${ativo}` : undefined}
          autoComplete="off"
          value={texto ?? escolhida?.nome ?? ""}
          placeholder={vazio ?? placeholder}
          onFocus={(e) => e.currentTarget.select()}
          onClick={() => {
            if (!aberto) {
              setTexto("");
              setAtivo(0);
            }
          }}
          onChange={(e) => {
            setTexto(e.target.value);
            setAtivo(0);
          }}
          onBlur={() => setTexto(null)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              if (!aberto) {
                setTexto("");
                setAtivo(0);
              } else mover(ativo + (e.key === "ArrowDown" ? 1 : -1));
            } else if (e.key === "Enter" && aberto) {
              e.preventDefault();
              escolher(filtradas[ativo]);
            } else if (e.key === "Escape" && aberto) {
              e.preventDefault();
              setTexto(null);
            }
          }}
          className="h-11 w-full rounded-md border border-borda-campo bg-fundo pr-9 pl-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-acao"
        />
        <ChevronsUpDown aria-hidden strokeWidth={1.5} className="pointer-events-none absolute top-3.5 right-3 size-4 text-texto-suave" />
        {aberto ? (
          <ul
            ref={lista}
            id={`${id}-lista`}
            role="listbox"
            aria-label={rotulo}
            className="absolute z-50 mt-1 max-h-60 w-full overflow-y-auto rounded-md border border-borda-superficie bg-fundo p-1 shadow-elevada"
          >
            {filtradas.length === 0 ? (
              <li className="px-3 py-2 text-texto-suave">Nada com esse nome.</li>
            ) : (
              filtradas.map((o, i) => (
                <li
                  key={o.id || "vazio"}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={o.id === valor}
                  // mousedown, não click: o blur do campo fecharia a lista antes.
                  onMouseDown={(e) => {
                    e.preventDefault();
                    escolher(o);
                  }}
                  onMouseEnter={() => setAtivo(i)}
                  className={cn(
                    "flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded px-3 py-1.5",
                    i === ativo && "bg-fundo-hover",
                    !o.id && "text-texto-suave",
                  )}
                >
                  {o.nome}
                  {o.id === valor ? <Check aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-acao" /> : null}
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>
      {name ? <input type="hidden" name={name} value={valor} /> : null}
      {dica}
    </div>
  );
}
