"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useFormStatus } from "react-dom";
import { habilitarAgendaSiguiente } from "./acciones";

/** Vuelve a pedir los datos del panel cada pocos segundos, para ver en vivo lo que pasa en el chat. */
export function RefrescoAutomatico({ cadaMs = 5000 }: { cadaMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), cadaMs);
    return () => clearInterval(id);
  }, [router, cadaMs]);
  return null;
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
