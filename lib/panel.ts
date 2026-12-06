// Consultas del panel de asesores. El SLA y los vencimientos se calculan con lib/reglas.ts.
import { prisma } from "./db";
import { compromisoVencido, mesDe, mesSiguiente, nombreMes, slaVencido } from "./reglas";

export type FilaCaso = {
  id: string;
  estado: string;
  tipo: string;
  patente: string | null;
  cliente: string | null;
  /** Desde cuándo espera respuesta el cliente (null si no hay nada pendiente). */
  esperandoDesde: Date | null;
  slaVencido: boolean;
  requiereAsesor: boolean;
  ultimaActividad: Date;
};

export async function listarCasos(ahora: Date): Promise<FilaCaso[]> {
  const casos = await prisma.caso.findMany({ include: { vehiculo: { include: { cliente: true } } } });
  const filas = casos.map((c) => {
    const pendiente =
      c.ultimoMensajeClienteAt && (!c.ultimaRespuestaAt || c.ultimaRespuestaAt < c.ultimoMensajeClienteAt);
    return {
      id: c.id,
      estado: c.estado,
      tipo: c.tipo,
      patente: c.vehiculo?.patente ?? null,
      cliente: c.vehiculo?.cliente?.nombre ?? null,
      esperandoDesde: pendiente ? c.ultimoMensajeClienteAt : null,
      slaVencido: slaVencido(c, ahora),
      requiereAsesor: c.requiereAsesor,
      ultimaActividad: maxFecha(c.ultimoMensajeClienteAt, c.ultimaRespuestaAt, c.createdAt),
    };
  });
  // Primero los que vencieron el SLA, después los que esperan respuesta, después por actividad reciente.
  const prioridad = (f: FilaCaso) => (f.slaVencido ? 0 : f.esperandoDesde || f.requiereAsesor ? 1 : 2);
  return filas.sort(
    (a, b) => prioridad(a) - prioridad(b) || b.ultimaActividad.getTime() - a.ultimaActividad.getTime(),
  );
}

export async function listarCompromisosVencidos(ahora: Date) {
  const compromisos = await prisma.compromiso.findMany({
    where: { estado: { in: ["PENDIENTE", "VENCIDO"] } },
    include: { caso: { include: { vehiculo: { include: { cliente: true } } } } },
    orderBy: { venceEl: "asc" },
  });
  return compromisos
    .filter((c) => c.estado === "VENCIDO" || compromisoVencido(c, ahora))
    .map((c) => ({
      id: c.id,
      casoId: c.casoId,
      descripcion: c.descripcion,
      responsable: c.responsable,
      venceEl: c.venceEl,
      patente: c.caso.vehiculo?.patente ?? null,
      cliente: c.caso.vehiculo?.cliente?.nombre ?? null,
    }));
}

export async function detalleCaso(id: string) {
  return prisma.caso.findUnique({
    where: { id },
    include: {
      vehiculo: { include: { cliente: { include: { telefonos: true } } } },
      mensajes: { orderBy: { createdAt: "asc" } },
      eventos: { orderBy: { createdAt: "asc" } },
      compromisos: { orderBy: { venceEl: "asc" } },
    },
  });
}
export type DetalleCaso = NonNullable<Awaited<ReturnType<typeof detalleCaso>>>;

export async function estadoAgendaSiguiente(ahora: Date) {
  const mes = mesSiguiente(mesDe(ahora));
  const agenda = await prisma.agendaMes.findUnique({ where: { mes } });
  return { mes, nombre: nombreMes(mes), habilitada: agenda?.habilitada ?? false };
}

export async function metricas(ahora: Date) {
  const [reutilizados, compromisos, mensajes] = await Promise.all([
    prisma.evento.findMany({ where: { tipo: "DATO_REUTILIZADO" }, select: { detalle: true } }),
    prisma.compromiso.findMany({ select: { estado: true, venceEl: true } }),
    prisma.mensaje.findMany({ select: { casoId: true, rol: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
  ]);

  // Cada evento lista los datos que no se volvieron a pedir: "No se volvieron a pedir: DNI, cobertura, ...".
  const preguntasEvitadas = reutilizados.reduce((n, e) => n + (e.detalle.split(":")[1]?.split(",").length ?? 0), 0);

  // Compromisos ya resueltos: cumplidos contra vencidos sin cumplir.
  const cumplidos = compromisos.filter((c) => c.estado === "CUMPLIDO").length;
  const vencidos = compromisos.filter((c) => c.estado === "VENCIDO" || compromisoVencido(c, ahora)).length;

  // Primera respuesta: por caso, del primer mensaje del cliente a la primera respuesta posterior.
  const porCaso = new Map<string, { cliente?: Date; respuesta?: Date }>();
  for (const m of mensajes) {
    const t = porCaso.get(m.casoId) ?? {};
    if (m.rol === "CLIENTE" && !t.cliente) t.cliente = m.createdAt;
    else if (m.rol !== "CLIENTE" && t.cliente && !t.respuesta) t.respuesta = m.createdAt;
    porCaso.set(m.casoId, t);
  }
  const tiempos = [...porCaso.values()]
    .filter((t) => t.cliente && t.respuesta)
    .map((t) => t.respuesta!.getTime() - t.cliente!.getTime());
  const primeraRespuestaMs = tiempos.length ? tiempos.reduce((a, b) => a + b, 0) / tiempos.length : null;

  return { preguntasEvitadas, cumplidos, resueltos: cumplidos + vencidos, primeraRespuestaMs };
}

function maxFecha(...fechas: (Date | null)[]): Date {
  return new Date(Math.max(...fechas.filter((f): f is Date => f !== null).map((f) => f.getTime())));
}
