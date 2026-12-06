import { connection } from "next/server";
import { detalleCaso, estadoAgendaSiguiente, listarCasos, listarCompromisosVencidos, metricas } from "@/lib/panel";
import { CompromisosVencidos, Detalle, ListaCasos, Metricas, Tarjeta } from "./bloques";
import { BotonAgenda, RefrescoAutomatico } from "./interactivos";

export async function ContenidoPanel({ searchParams }: { searchParams: Promise<{ caso?: string | string[] }> }) {
  await connection(); // datos siempre frescos: se lee la base en cada pedido
  const ahora = new Date();
  const { caso } = await searchParams;

  const [filas, vencidos, met, agenda] = await Promise.all([
    listarCasos(ahora),
    listarCompromisosVencidos(ahora),
    metricas(ahora),
    estadoAgendaSiguiente(ahora),
  ]);
  const idPedido = typeof caso === "string" ? caso : undefined;
  const seleccionado = idPedido && filas.some((f) => f.id === idPedido) ? idPedido : filas[0]?.id;
  const detalle = seleccionado ? await detalleCaso(seleccionado) : null;

  return (
    <>
      <RefrescoAutomatico />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">Bandeja de asesores</h1>
          <p className="text-sm text-zinc-500">Casos de postventa con su estado, compromisos y tiempos de respuesta.</p>
        </div>
        <BotonAgenda nombreMes={agenda.nombre} habilitada={agenda.habilitada} />
      </div>
      <Metricas m={met} />
      <CompromisosVencidos items={vencidos} ahora={ahora} />
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <ListaCasos filas={filas} seleccionado={seleccionado} ahora={ahora} />
        {detalle ? (
          <Detalle caso={detalle} ahora={ahora} />
        ) : (
          <Tarjeta><p className="px-4 py-6 text-sm text-zinc-400">No hay casos cargados.</p></Tarjeta>
        )}
      </div>
    </>
  );
}
