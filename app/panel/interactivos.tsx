"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { habilitarAgendaSiguiente, regenerarResumen } from "./acciones";

export function BotonResumen({ casoId, hayResumen }: { casoId: string; hayResumen: boolean }) {
  return (
    <form action={regenerarResumen.bind(null, casoId)}>
      <BotonResumenEnviar hayResumen={hayResumen} />
    </form>
  );
}

function BotonResumenEnviar({ hayResumen }: { hayResumen: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded px-2 py-0.5 text-xs font-medium text-sky-700 ring-1 ring-sky-200 hover:bg-sky-50 disabled:opacity-60"
    >
      {pending ? "Generando…" : hayResumen ? "Regenerar" : "Generar resumen"}
    </button>
  );
}

/** Vuelve a pedir los datos del panel cada pocos segundos, para ver en vivo lo que pasa en el chat. */
export function RefrescoAutomatico({ cadaMs = 5000 }: { cadaMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), cadaMs);
    return () => clearInterval(id);
  }, [router, cadaMs]);
  return null;
}

/** Dato personal enmascarado, con un botón para verlo completo. */
export function DatoSensible({ enmascarado, completo }: { enmascarado: string; completo: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="tabular-nums">{visible ? completo : enmascarado}</span>
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        className="text-xs font-medium text-zinc-400 underline-offset-2 hover:text-zinc-700 hover:underline"
      >
        {visible ? "ocultar" : "ver"}
      </button>
    </span>
  );
}

export function BotonAgenda({ nombreMes, habilitada }: { nombreMes: string; habilitada: boolean }) {
  if (habilitada) {
    return (
      <span className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">
        <span className="h-2 w-2 rounded-full bg-emerald-500" />
        Agenda de {nombreMes} habilitada
      </span>
    );
  }
  return (
    <form action={habilitarAgendaSiguiente}>
      <BotonEnviar nombreMes={nombreMes} />
    </form>
  );
}

function BotonEnviar({ nombreMes }: { nombreMes: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-zinc-700 disabled:opacity-60"
    >
      {pending ? "Habilitando…" : `Habilitar agenda de ${nombreMes}`}
    </button>
  );
}
