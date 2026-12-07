// Operaciones sobre casos que aplican las reglas duras de lib/reglas.ts contra la base.
import { prisma } from "./db";
import { esEstado, type TipoCaso } from "./dominio";
import { evaluarPedidoDeMes, nombreMes, transicionValida } from "./reglas";

export type ResultadoCambioEstado =
  | { ok: true; estado: string }
  | { ok: false; estado: string; error: string };

/** Transición validada. Si es inválida se rechaza y queda registrada como evento. */
export async function cambiarEstado(
  casoId: string,
  hacia: string,
  motivo: string,
): Promise<ResultadoCambioEstado> {
  const caso = await prisma.caso.findUniqueOrThrow({ where: { id: casoId } });
  const desde = caso.estado;

  if (!esEstado(desde) || !esEstado(hacia) || !transicionValida(desde, hacia, caso.tipo as TipoCaso)) {
    await prisma.evento.create({
      data: { casoId, tipo: "TRANSICION_RECHAZADA", detalle: `${desde} → ${hacia}. Motivo: ${motivo}` },
    });
    return { ok: false, estado: desde, error: `No se puede pasar de ${desde} a ${hacia}` };
  }

  await prisma.$transaction([
    // Al entrar en lista de espera, los turnos ofrecidos antes dejan de valer: no se reservan con un "el primero".
    prisma.caso.update({
      where: { id: casoId },
      data: { estado: hacia, ...(hacia === "EN_LISTA_ESPERA" ? { slotsOfrecidos: null } : {}) },
    }),
    prisma.evento.create({
      data: { casoId, tipo: "CAMBIO_ESTADO", detalle: `${desde} → ${hacia}. Motivo: ${motivo}` },
    }),
  ]);
  return { ok: true, estado: hacia };
}

export type ResultadoPedirMes =
  | { habilitada: true }
  | { habilitada: false; enListaEspera: boolean; compromisoId?: string; error?: string };

/**
 * El cliente pide un turno en `mes` (YYYY-MM). Si el mes no está habilitado, el caso pasa a
 * lista de espera y se crea el compromiso de avisar (sin duplicarlo si ya existía).
 */
export async function pedirMes(casoId: string, mes: string, ahora = new Date()): Promise<ResultadoPedirMes> {
  const agenda = await prisma.agendaMes.findUnique({ where: { mes } });
  const resultado = evaluarPedidoDeMes(mes, agenda?.habilitada ?? false, ahora);
  if (resultado.habilitada) return { habilitada: true };

  const caso = await prisma.caso.findUniqueOrThrow({ where: { id: casoId } });
  if (caso.estado !== resultado.nuevoEstado) {
    const cambio = await cambiarEstado(casoId, resultado.nuevoEstado, `Agenda de ${nombreMes(mes)} no habilitada`);
    if (!cambio.ok) return { habilitada: false, enListaEspera: false, error: cambio.error };
  }

  const { descripcion, responsable, venceEl } = resultado.compromiso;
  const existente = await prisma.compromiso.findFirst({
    where: { casoId, descripcion, estado: "PENDIENTE" },
  });
  if (existente) return { habilitada: false, enListaEspera: true, compromisoId: existente.id };

  const compromiso = await prisma.compromiso.create({
    data: { casoId, descripcion, responsable, venceEl },
  });
  await prisma.evento.create({
    data: { casoId, tipo: "COMPROMISO_CREADO", detalle: descripcion },
  });
  return { habilitada: false, enListaEspera: true, compromisoId: compromiso.id };
}
