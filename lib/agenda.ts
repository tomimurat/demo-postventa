// Generación de slots y habilitación de meses de agenda. La usan el seed y el panel.
import type { PrismaClient } from "@prisma/client";
import { prisma } from "./db";
import { TALLERES, type TipoSlot } from "./dominio";
import { fechaART, partesART } from "./reglas";

export const HORAS_SLOT: Record<TipoSlot, string[]> = {
  REPARACION: ["08:30", "10:30", "14:00"],
  DIAGNOSTICO: ["09:00", "15:30"],
};

export type SlotNuevo = { fecha: Date; hora: string; taller: string; tipo: TipoSlot; disponible: boolean };

/**
 * Slots de los días hábiles del mes `mes` (YYYY-MM) desde el día `desdeDia`, en ambos talleres.
 * Con `ocupados`, uno de cada cuatro viene tomado (para que la agenda del mes en curso se vea real).
 */
/** Días sin turnos (mes-día): Navidad y Año Nuevo. */
const FERIADOS_FIJOS = ["12-25", "1-1"];

export function generarSlots(mes: string, desdeDia = 1, ocupados = false): SlotNuevo[] {
  const [anio, m] = mes.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(anio, m, 0)).getUTCDate();
  const slots: SlotNuevo[] = [];
  let n = 0;
  for (let dia = desdeDia; dia <= ultimoDia; dia++) {
    const { diaSemana } = partesART(fechaART(anio, m, dia, 12));
    if (diaSemana === 0 || diaSemana === 6 || FERIADOS_FIJOS.includes(`${m}-${dia}`)) continue;
    for (const taller of TALLERES) {
      for (const tipo of ["REPARACION", "DIAGNOSTICO"] as const) {
        for (const hora of HORAS_SLOT[tipo]) {
          const [h, min] = hora.split(":").map(Number);
          const disponible = !ocupados || n++ % 4 !== 3;
          slots.push({ fecha: fechaART(anio, m, dia, h, min), hora, taller, tipo, disponible });
        }
      }
    }
  }
  return slots;
}

/** Habilita el mes y genera sus slots. Es idempotente: si ya tiene slots, no los duplica. */
export async function habilitarMes(mes: string, db: PrismaClient = prisma) {
  const [anio, m] = mes.split("-").map(Number);
  const desde = fechaART(anio, m, 1);
  const hasta = fechaART(m === 12 ? anio + 1 : anio, m === 12 ? 1 : m + 1, 1);

  const existentes = await db.slot.count({ where: { fecha: { gte: desde, lt: hasta } } });
  const nuevos = existentes > 0 ? [] : generarSlots(mes);
  await db.$transaction([
    db.agendaMes.upsert({ where: { mes }, create: { mes, habilitada: true }, update: { habilitada: true } }),
    db.slot.createMany({ data: nuevos }),
  ]);
  return { mes, slotsCreados: nuevos.length };
}
