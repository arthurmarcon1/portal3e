"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { alterarTelasDoContrato } from "@/features/acessos/actions";
import type { ConfiguracaoDeTelas, TelasDoContrato } from "@/features/acessos/queries";
import { MODULOS, ROTULOS_MODULO } from "@/lib/auth/modulos";
import { chaveDaTela, PUBLICOS_EXTERNOS, ROTULOS_PUBLICO, telaOcultavel } from "@/lib/auth/telas";

/**
 * Grade módulo × público de um contrato. Marcado = o contrato mostra a tela;
 * desmarcar esconde. O perfil continua decidindo o resto: o contrato só tira.
 */
export function TelaTelas({ configuracao, podeEditar }: { configuracao: ConfiguracaoDeTelas; podeEditar: boolean }) {
  const { contratos } = configuracao;
  const [selecionado, setSelecionado] = useState(contratos[0]?.id ?? "");
  const contrato = contratos.find((c) => c.id === selecionado) ?? contratos[0];

  if (!contrato) {
    return (
      <div className="superficie px-4 py-10 text-center">
        <p className="font-medium">Nenhum contrato ativo.</p>
        <p className="mx-auto mt-1 max-w-md text-sm text-texto-suave">
          Cadastre um contrato em Cadastro › Contratos para escolher o que ele mostra.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
      <nav aria-label="Contratos" className="overflow-hidden superficie">
        <ul className="divide-y divide-borda">
          {contratos.map((c) => {
            const ativo = c.id === contrato.id;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setSelecionado(c.id)}
                  aria-current={ativo ? "true" : undefined}
                  className={`w-full px-3 py-2 text-left text-sm ${ativo ? "bg-fundo-alt font-medium" : "hover:bg-fundo-hover"}`}
                >
                  {c.nome}
                  <span className="block text-xs text-texto-suave">
                    {c.ocultas.length === 0
                      ? "Mostra tudo o que o perfil permite"
                      : c.ocultas.length === 1
                        ? "1 tela escondida"
                        : `${c.ocultas.length} telas escondidas`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <GradeDoContrato key={contrato.id} contrato={contrato} teto={configuracao.teto} podeEditar={podeEditar} />
    </div>
  );
}

function GradeDoContrato({
  contrato,
  teto,
  podeEditar,
}: {
  contrato: TelasDoContrato;
  teto: ConfiguracaoDeTelas["teto"];
  podeEditar: boolean;
}) {
  const [ocultas, setOcultas] = useState<string[]>(contrato.ocultas);
  const [salvando, setSalvando] = useState(false);

  const tetoPorTipo = useMemo(
    () => Object.fromEntries(Object.entries(teto).map(([tipo, modulos]) => [tipo, new Set(modulos)])),
    [teto],
  );
  const modulos = MODULOS.filter((m) => PUBLICOS_EXTERNOS.some((p) => telaOcultavel(p, m, tetoPorTipo)) || m === "documentos");
  const mudou = [...ocultas].sort().join("|") !== contrato.ocultas.join("|");

  function alternar(chave: string, mostra: boolean) {
    setOcultas((atual) => (mostra ? atual.filter((c) => c !== chave) : [...atual, chave]));
  }

  async function salvar() {
    setSalvando(true);
    const r = await alterarTelasDoContrato({ contrato_id: contrato.id, ocultas });
    setSalvando(false);
    if (r.ok) toast.success(`Telas de ${contrato.nome} atualizadas.`);
    else toast.error(r.erro);
  }

  return (
    <div className="grid gap-3">
      <div>
        <h2 className="text-base font-semibold">{contrato.nome}</h2>
        <p className="text-sm text-texto-suave">
          Desmarque o que este contrato não deve mostrar. Vale para todos os usuários de fora da 3e ligados a ele.
        </p>
      </div>

      <div className="overflow-x-auto superficie">
        <table className="w-full text-sm">
          <caption className="sr-only">Telas que o contrato {contrato.nome} mostra, por público</caption>
          <thead className="bg-fundo-alt">
            <tr>
              <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-texto-suave">
                Tela
              </th>
              {PUBLICOS_EXTERNOS.map((p) => (
                <th key={p} scope="col" className="px-3 py-2 text-center text-xs font-medium text-texto-suave">
                  {ROTULOS_PUBLICO[p]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {modulos.map((modulo) => (
              <tr key={modulo} className="border-t border-borda">
                <th scope="row" className="px-3 py-2 text-left font-normal">
                  {ROTULOS_MODULO[modulo]}
                </th>
                {PUBLICOS_EXTERNOS.map((publico) => {
                  if (!telaOcultavel(publico, modulo, tetoPorTipo)) {
                    const sempre = publico === "funcionario" && modulo === "documentos";
                    return (
                      <td key={publico} className="px-3 py-2 text-center text-xs text-texto-suave">
                        {sempre ? "Sempre" : <span aria-label="Não se aplica">—</span>}
                      </td>
                    );
                  }
                  const chave = chaveDaTela(publico, modulo);
                  return (
                    <td key={publico} className="px-3 py-2 text-center">
                      <Checkbox
                        checked={!ocultas.includes(chave)}
                        disabled={!podeEditar}
                        onCheckedChange={(v) => alternar(chave, v === true)}
                        aria-label={`${ROTULOS_MODULO[modulo]} para ${ROTULOS_PUBLICO[publico]}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-sm text-texto-suave">
        “Sempre”: os documentos do funcionário não se escondem — é onde ele dá ciência. “—”: o perfil daquele
        público nunca tem essa tela.
      </p>

      {podeEditar ? (
        <div className="flex items-center gap-3">
          <Button type="button" onClick={salvar} disabled={salvando || !mudou}>
            {salvando ? "Salvando…" : "Salvar telas"}
          </Button>
          {mudou ? (
            <Button type="button" variant="outline" onClick={() => setOcultas(contrato.ocultas)} disabled={salvando}>
              Descartar
            </Button>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-texto-suave">
          Você tem acesso de leitura a esta tela. Alterar exige administracao:editar.
        </p>
      )}
    </div>
  );
}
