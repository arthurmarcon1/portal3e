"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { AvisoErro } from "@/components/aviso-erro";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { reabrirMes } from "@/features/alimentacoes/actions";

/** Só o Admin geral vê: reabre o mês, com motivo, que vai à auditoria (0050). */
export function FormularioReabertura({ contratoId, competencia, rotuloDoMes }: { contratoId: string; competencia: string; rotuloDoMes: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (!aberto) {
    return (
      <Button type="button" variant="outline" className="min-h-11" onClick={() => setAberto(true)}>
        Reabrir {rotuloDoMes}
      </Button>
    );
  }

  async function reabrir() {
    setErro(null);
    setEnviando(true);
    const r = await reabrirMes({ contrato_id: contratoId, competencia, motivo });
    setEnviando(false);
    if (!r.ok) return setErro(r.erro);
    toast.success(`Mês de ${rotuloDoMes} reaberto.`);
    router.refresh();
  }

  return (
    <div className="grid max-w-xl gap-2">
      <AvisoErro mensagem={erro} />
      <Label htmlFor="motivo-reabertura">Por que reabrir?</Label>
      <p className="text-sm text-texto-suave">O motivo fica na auditoria e no histórico deste mês. Com o mês aberto, os lançamentos voltam a poder mudar.</p>
      <Textarea id="motivo-reabertura" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={1000} />
      <div className="flex gap-2">
        <Button type="button" className="min-h-11" disabled={enviando || motivo.trim().length < 10} onClick={reabrir}>
          {enviando ? "Reabrindo…" : "Reabrir o mês"}
        </Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => setAberto(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}
