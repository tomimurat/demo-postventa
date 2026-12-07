import Link from "next/link";
import type { ReactNode } from "react";
import { dni, dniEnmascarado, duracion, emailEnmascarado, fecha, fechaHora, telefono, telefonoEnmascarado } from "@/lib/formato";
import type { DetalleCaso, FilaCaso } from "@/lib/panel";
import { compromisoVencido, slaVencido } from "@/lib/reglas";
import { COBERTURA, ESTADO, EVENTO, legible, RESPONSABLE, ROL, TIPO_CASO } from "./etiquetas";
import { BotonResumen, DatoSensible } from "./interactivos";

export function Tarjeta({ titulo, extra, children, className = "" }: {
  titulo?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`rounded-lg border border-zinc-200 bg-white shadow-sm ${className}`}>
      {titulo && (
        <header className="flex items-center justify-between border-b border-zinc-100 px-4 py-2.5">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{titulo}</h2>
          {extra}
        </header>
      )}
      {children}
    </section>
  );
}

export function ChipEstado({ estado }: { estado: string }) {
  const e = ESTADO[estado] ?? { texto: estado, clase: "bg-zinc-100 text-zinc-700 ring-zinc-300" };
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${e.clase}`}>
      {e.texto}
    </span>
  );
}

function Patente({ valor }: { valor: string | null }) {
  if (!valor) return <span className="text-zinc-400">—</span>;
  return (
    <span className="rounded border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 font-mono text-xs font-semibold tracking-wider text-zinc-800">
      {valor}
    </span>
  );
}

// ---------- Métricas ----------

export function Metricas({ m }: {
  m: { preguntasEvitadas: number; cumplidos: number; resueltos: number; primeraRespuestaMs: number | null };
}) {
  const items = [
    { titulo: "Preguntas repetidas evitadas", valor: String(m.preguntasEvitadas), nota: "datos que no se volvieron a pedir" },
    { titulo: "Compromisos cumplidos a tiempo", valor: `${m.cumplidos} de ${m.resueltos}`, nota: "entre cumplidos y vencidos" },
    {
      titulo: "Primera respuesta (promedio)",
      valor: m.primeraRespuestaMs === null ? "—" : duracion(m.primeraRespuestaMs),
      nota: "desde el primer mensaje del cliente",
    },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {items.map((i) => (
        <div key={i.titulo} className="rounded-lg border border-zinc-200 bg-white px-4 py-3 shadow-sm">
          <div className="text-xs font-medium text-zinc-500">{i.titulo}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-zinc-900">{i.valor}</div>
          <div className="text-xs text-zinc-400">{i.nota}</div>
        </div>
      ))}
    </div>
  );
}

// ---------- Compromisos vencidos ----------

export function CompromisosVencidos({ items, ahora }: {
  items: { id: string; casoId: string; descripcion: string; responsable: string; venceEl: Date; patente: string | null; cliente: string | null }[];
  ahora: Date;
}) {
  if (items.length === 0) return null;
  return (
    <section className="rounded-lg border border-red-200 bg-red-50/60 shadow-sm">
      <header className="flex items-center gap-2 border-b border-red-100 px-4 py-2.5">
        <span className="h-2 w-2 rounded-full bg-red-500" />
        <h2 className="text-xs font-semibold uppercase tracking-wide text-red-700">
          Compromisos vencidos ({items.length})
        </h2>
      </header>
      <ul className="divide-y divide-red-100">
        {items.map((c) => (
          <li key={c.id}>
            <Link href={`/panel?caso=${c.casoId}`} scroll={false}
              className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-sm hover:bg-red-50">
              <span className="font-medium text-zinc-900">{c.descripcion}</span>
              <span className="text-zinc-600">{c.cliente ?? "Cliente sin identificar"}</span>
              <Patente valor={c.patente} />
              <span className="text-zinc-500">Responsable: {RESPONSABLE[c.responsable] ?? c.responsable}</span>
              <span className="ml-auto font-medium text-red-700">
                venció hace {duracion(ahora.getTime() - c.venceEl.getTime())}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------- Lista de casos ----------

function SinRespuesta({ fila, ahora }: { fila: FilaCaso; ahora: Date }) {
  if (!fila.esperandoDesde) return <span className="text-zinc-400">Respondido</span>;
  const espera = duracion(ahora.getTime() - fila.esperandoDesde.getTime());
  if (fila.slaVencido) {
    return (
      <span className="inline-flex flex-col items-end">
        <span className="font-semibold text-red-600">{espera}</span>
        <span className="text-[10px] font-semibold uppercase tracking-wide text-red-500">SLA vencido</span>
      </span>
    );
  }
  return <span className="font-medium text-amber-700">{espera}</span>;
}

export function ListaCasos({ filas, seleccionado, ahora }: { filas: FilaCaso[]; seleccionado?: string; ahora: Date }) {
  return (
    <Tarjeta titulo={`Casos (${filas.length})`} className="self-start">
      <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 border-b border-zinc-100 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
        <span>Cliente · vehículo · estado</span><span className="text-right">Sin respuesta</span>
      </div>
      <ul className="divide-y divide-zinc-100">
        {filas.map((f) => (
          <li key={f.id}>
            <Link
              href={`/panel?caso=${f.id}`}
              scroll={false}
              className={`grid grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-3 text-sm transition-colors ${
                f.id === seleccionado ? "bg-zinc-100" : "hover:bg-zinc-50"
              } ${f.slaVencido ? "border-l-2 border-red-500 pl-[14px]" : ""}`}
            >
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`truncate font-medium ${f.cliente ? "text-zinc-900" : "italic font-normal text-zinc-400"}`}>
                    {f.cliente ?? "Sin identificar"}
                  </span>
                  {f.requiereAsesor && (
                    <span className="shrink-0 rounded bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-orange-700">
                      Asesor
                    </span>
                  )}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <ChipEstado estado={f.estado} />
                  <Patente valor={f.patente} />
                  <span className="text-xs text-zinc-500">{TIPO_CASO[f.tipo] ?? f.tipo}</span>
                </span>
              </span>
              <span className="text-right text-sm"><SinRespuesta fila={f} ahora={ahora} /></span>
            </Link>
          </li>
        ))}
      </ul>
    </Tarjeta>
  );
}

// ---------- Resumen IA ----------

function ResumenIA({ caso }: { caso: DetalleCaso }) {
  const ultimoMensaje = caso.mensajes.at(-1)?.createdAt;
  const desactualizado = !!(caso.resumenIA && caso.resumenIAAt && ultimoMensaje && ultimoMensaje > caso.resumenIAAt);
  const lineas = (caso.resumenIA ?? "").split("\n").filter(Boolean);
  return (
    <Tarjeta titulo="Resumen IA" extra={<BotonResumen casoId={caso.id} hayResumen={!!caso.resumenIA} />}>
      {lineas.length === 0 ? (
        <div className="m-3 rounded-md border border-dashed border-zinc-300 bg-zinc-50 px-3 py-4 text-sm text-zinc-500">
          <p className="font-medium text-zinc-600">Qué pidió · Qué se hizo · Qué falta</p>
          <p className="mt-1">Generá el resumen para tomar el caso sin leer todo el chat.</p>
        </div>
      ) : (
        <div className="px-4 py-3">
          <dl className="flex flex-col gap-1.5 text-sm">
            {lineas.map((l, i) => {
              const [titulo, ...resto] = l.split(":");
              return resto.length ? (
                <div key={i}>
                  <dt className="inline font-semibold text-zinc-800">{titulo}:</dt>
                  <dd className="inline text-zinc-700">{resto.join(":")}</dd>
                </div>
              ) : (
                <p key={i} className="text-zinc-700">{l}</p>
              );
            })}
          </dl>
          <p className="mt-2 text-[11px] text-zinc-400">
            {caso.resumenIAAt && `Generado ${fechaHora(caso.resumenIAAt)}`}
            {desactualizado && <span className="ml-1 font-medium text-amber-700">· hay mensajes nuevos, conviene regenerarlo</span>}
          </p>
        </div>
      )}
    </Tarjeta>
  );
}

// ---------- Detalle del caso ----------

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-zinc-500">{etiqueta}</dt>
      <dd className="text-zinc-900">{children ?? <span className="text-zinc-400">—</span>}</dd>
    </>
  );
}

export function Detalle({ caso, ahora }: { caso: DetalleCaso; ahora: Date }) {
  const cliente = caso.vehiculo?.cliente;
  const v = caso.vehiculo;
  const vencido = slaVencido(caso, ahora);
  const esperando =
    caso.ultimoMensajeClienteAt && (!caso.ultimaRespuestaAt || caso.ultimaRespuestaAt < caso.ultimoMensajeClienteAt);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Tarjeta>
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <h2 className="text-lg font-semibold text-zinc-900">{cliente?.nombre ?? "Cliente sin identificar"}</h2>
          <Patente valor={v?.patente ?? null} />
          <ChipEstado estado={caso.estado} />
          <span className="text-sm text-zinc-500">{TIPO_CASO[caso.tipo] ?? caso.tipo}</span>
          {esperando && caso.ultimoMensajeClienteAt && (
            <span className={`ml-auto rounded-md px-2 py-1 text-xs font-semibold ${vencido ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>
              Esperando respuesta hace {duracion(ahora.getTime() - caso.ultimoMensajeClienteAt.getTime())}
              {vencido && " · SLA vencido"}
            </span>
          )}
        </div>
      </Tarjeta>

      <div className="grid gap-4 xl:grid-cols-2">
        <Tarjeta titulo="Ficha del caso">
          <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 px-4 py-3 text-sm">
            <Dato etiqueta="DNI">
              {cliente?.dni ? <DatoSensible enmascarado={dniEnmascarado(cliente.dni)} completo={dni(cliente.dni)} /> : null}
            </Dato>
            <Dato etiqueta="Teléfonos">
              {cliente?.telefonos.length ? (
                <span className="flex flex-col">
                  {cliente.telefonos.map((t) => (
                    <DatoSensible key={t.id} enmascarado={telefonoEnmascarado(t.numero)} completo={telefono(t.numero)} />
                  ))}
                </span>
              ) : null}
            </Dato>
            <Dato etiqueta="Email">
              {cliente?.email ? <DatoSensible enmascarado={emailEnmascarado(cliente.email)} completo={cliente.email} /> : null}
            </Dato>
            <Dato etiqueta="Vehículo">
              {v?.modelo ? [v.marca, v.modelo, v.version].filter(Boolean).join(" ") : null}
            </Dato>
            <Dato etiqueta="Kilometraje">{v?.km != null ? `${v.km.toLocaleString("es-AR")} km` : null}</Dato>
            {caso.tipo === "REPARACION_SINIESTRO" && (
              <>
                <Dato etiqueta="Aseguradora">{caso.aseguradora}</Dato>
                <Dato etiqueta="N° de siniestro">{caso.nroSiniestro}</Dato>
                <Dato etiqueta="Cobertura">{caso.cobertura ? COBERTURA[caso.cobertura] ?? caso.cobertura : null}</Dato>
                <Dato etiqueta="Diagnóstico">{caso.fechaDiagnostico ? `Realizado el ${fecha(caso.fechaDiagnostico)}` : null}</Dato>
                <Dato etiqueta="Seguro">{caso.seguroAprobado ? "Reparación aprobada" : "Pendiente de aprobación"}</Dato>
              </>
            )}
            <Dato etiqueta="Taller">{caso.taller}</Dato>
            <Dato etiqueta="Turno">{caso.fechaTurno ? fechaHora(caso.fechaTurno) : null}</Dato>
            <Dato etiqueta="Fecha preferida">{caso.fechaPreferida}</Dato>
          </dl>
        </Tarjeta>

        <div className="flex flex-col gap-4">
          <ResumenIA caso={caso} />

          <Tarjeta titulo={`Compromisos (${caso.compromisos.length})`}>
            {caso.compromisos.length === 0 ? (
              <p className="px-4 py-3 text-sm text-zinc-400">Sin compromisos registrados.</p>
            ) : (
              <ul className="divide-y divide-zinc-100">
                {caso.compromisos.map((c) => {
                  const venc = c.estado === "VENCIDO" || compromisoVencido(c, ahora);
                  const etiqueta = c.estado === "CUMPLIDO" ? "Cumplido" : venc ? "Vencido" : "Pendiente";
                  const color = c.estado === "CUMPLIDO" ? "text-emerald-700" : venc ? "text-red-600" : "text-amber-700";
                  return (
                    <li key={c.id} className="flex items-start justify-between gap-3 px-4 py-2.5 text-sm">
                      <div>
                        <div className="text-zinc-900">{c.descripcion}</div>
                        <div className="text-xs text-zinc-500">
                          {RESPONSABLE[c.responsable] ?? c.responsable} · vence {fechaHora(c.venceEl)}
                        </div>
                      </div>
                      <span className={`whitespace-nowrap text-xs font-semibold ${color}`}>{etiqueta}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Tarjeta>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Tarjeta titulo="Línea de tiempo">
          <ol className="relative mx-4 my-3 border-l border-zinc-200">
            {caso.eventos.map((e) => (
              <li key={e.id} className="mb-3 ml-4 last:mb-0">
                <span className={`absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-white ${
                  e.tipo === "TRANSICION_RECHAZADA" || e.tipo === "REGLA_APLICADA" ? "bg-red-500"
                    : ["TELEFONO_VINCULADO", "DATO_REUTILIZADO", "AVISO_AUTOMATICO", "COMPROMISO_CUMPLIDO"].includes(e.tipo) ? "bg-emerald-500"
                    : "bg-zinc-400"}`} />
                <div className="text-xs text-zinc-400">{fechaHora(e.createdAt)}</div>
                <div className="text-sm font-medium text-zinc-800">{EVENTO[e.tipo] ?? e.tipo}</div>
                <div className="text-sm text-zinc-600">{legible(e.detalle)}</div>
              </li>
            ))}
          </ol>
        </Tarjeta>

        <Tarjeta titulo={`Conversación (${caso.mensajes.length})`}>
          <div className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto bg-zinc-50/60 px-3 py-3">
            {caso.mensajes.map((m) => {
              const cliente = m.rol === "CLIENTE";
              return (
                <div key={m.id} className={`flex flex-col ${cliente ? "items-start" : "items-end"}`}>
                  <div className={`max-w-[85%] rounded-lg px-3 py-2 text-sm shadow-sm ${
                    cliente ? "bg-white text-zinc-800 ring-1 ring-zinc-200"
                      : m.rol === "IA" ? "bg-sky-50 text-zinc-800 ring-1 ring-sky-100"
                      : "bg-emerald-50 text-zinc-800 ring-1 ring-emerald-100"}`}>
                    {m.texto}
                  </div>
                  <div className="mt-0.5 px-1 text-[11px] text-zinc-400">
                    {ROL[m.rol] ?? m.rol} · {fechaHora(m.createdAt)}
                    {cliente && m.telefono && ` · ${telefonoEnmascarado(m.telefono)}`}
                  </div>
                </div>
              );
            })}
          </div>
        </Tarjeta>
      </div>
    </div>
  );
}
