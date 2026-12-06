import type { Metadata } from "next";
import { Suspense } from "react";
import { ContenidoPanel } from "./contenido";

export const metadata: Metadata = { title: "Panel de asesores · Demo" };

function Cargando() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true">
      <div className="h-12 w-72 animate-pulse rounded-md bg-zinc-200/70" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-lg bg-zinc-200/70" />)}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="h-96 animate-pulse rounded-lg bg-zinc-200/70" />
        <div className="h-96 animate-pulse rounded-lg bg-zinc-200/70" />
      </div>
    </div>
  );
}

export default function PaginaPanel({ searchParams }: PageProps<"/panel">) {
  return (
    <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-6 py-5">
      <Suspense fallback={<Cargando />}>
        <ContenidoPanel searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
