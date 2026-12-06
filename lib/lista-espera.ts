// Escena 4: cuando se habilita un mes, cada caso en lista de espera recibe solo la propuesta de turno
// y el compromiso "Avisar cuando se habilite la agenda" queda cumplido. Nadie se olvidó.
import { prisma } from "./db";
import { diaMes } from "./formato";
import { fechaART, nombreMes } from "./reglas";

const HORA_PREFERIDA = "10:30";

export async function avisarListaEspera(mes: string): Promise<number> {
  const [anio, m] = mes.split("-").map(Number);
  const inicio = fechaART(anio, m, 1);
  const fin = fechaART(m === 12 ? anio + 1 : anio, m === 12 ? 1 : m + 1, 1);
  const casos = await prisma.caso.findMany({
    where: { estado: "EN_LISTA_ESPERA" },
    include: {
      vehiculo: { include: { cliente: { include: { telefonos: true } } } },
      mensajes: { where: { rol: "CLIENTE" }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  let avisados = 0;
  for (const caso of casos) {
    // Si ya se le ofreció un turno de este mes y todavía no respondió, no se repite el aviso.
    const yaAvisado = await prisma.evento.findFirst({
      where: { casoId: caso.id, tipo: "AVISO_AUTOMATICO", detalle: { endsWith: `al habilitarse ${nombreMes(mes)}` } },
    });
    if (yaAvisado && caso.slotsOfrecidos) continue;

    // Día preferido ("18/01") si cae en este mes; si no, desde el principio del mes.
    const pref = caso.fechaPreferida?.match(/^(\d{1,2})\/(\d{1,2})$/);
    const dia = pref && Number(pref[2]) === m ? Number(pref[1]) : 1;
    const candidatos = await prisma.slot.findMany({
      where: { tipo: "REPARACION", disponible: true, fecha: { gte: fechaART(anio, m, dia), lt: fin } },
      orderBy: { fecha: "asc" },
      take: 40,
    });
    if (candidatos.length === 0 || candidatos[0].fecha < inicio) continue;
    // Del primer día con lugar, preferir 10:30 y el taller del caso.
    const primerDia = diaMes(candidatos[0].fecha);
    const delDia = candidatos.filter((s) => diaMes(s.fecha) === primerDia);
    const puntaje = (s: (typeof delDia)[number]) => (s.hora === HORA_PREFERIDA ? 0 : 2) + (s.taller === caso.taller ? 0 : 1);
    const slot = [...delDia].sort((a, b) => puntaje(a) - puntaje(b) || a.fecha.getTime() - b.fecha.getTime())[0];

    const nombre = caso.vehiculo?.cliente?.nombre?.split(" ")[0];
    const telefono = caso.mensajes[0]?.telefono ?? caso.vehiculo?.cliente?.telefonos[0]?.numero ?? null;
    const texto =
      `Hola${nombre ? ` ${nombre}` : ""}, ya está la agenda de ${nombreMes(mes)}: ` +
      `tengo el ${diaMes(slot.fecha)} a las ${slot.hora} en ${slot.taller}, ¿lo reservo?`;
    const pendientes = await prisma.compromiso.findMany({
      where: { casoId: caso.id, estado: "PENDIENTE", descripcion: { startsWith: "Avisar cuando se habilite la agenda" } },
    });

    await prisma.$transaction([
      prisma.mensaje.create({ data: { casoId: caso.id, rol: "IA", texto, telefono } }),
      prisma.caso.update({
        where: { id: caso.id },
        data: { slotsOfrecidos: JSON.stringify([slot.id]), ultimaRespuestaAt: new Date() },
      }),
      prisma.evento.create({
        data: { casoId: caso.id, tipo: "AVISO_AUTOMATICO", detalle: `Se ofreció el ${diaMes(slot.fecha)} ${slot.hora} (${slot.taller}) al habilitarse ${nombreMes(mes)}` },
      }),
      ...pendientes.flatMap((k) => [
        prisma.compromiso.update({ where: { id: k.id }, data: { estado: "CUMPLIDO" } }),
        prisma.evento.create({ data: { casoId: caso.id, tipo: "COMPROMISO_CUMPLIDO", detalle: k.descripcion } }),
      ]),
    ]);
    avisados++;
  }
  return avisados;
}
