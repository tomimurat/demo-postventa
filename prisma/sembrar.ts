// Datos de la demo. TODO es ficticio: nombres, DNI, patentes, siniestros, mails (example.com) y teléfonos (rango 5555).
// Las fechas son relativas a `ahora`: el mes actual queda habilitado desde mañana y el siguiente bloqueado.
import type { PrismaClient } from "@prisma/client";
import { TELEFONOS_DEMO } from "../lib/demo";
import { TALLERES, type TipoSlot } from "../lib/dominio";
import { fechaART, mesDe, mesSiguiente, nombreMes, partesART } from "../lib/reglas";

const ASEGURADORA = "Seguros del Centro";
const HORAS: Record<TipoSlot, string[]> = {
  REPARACION: ["08:30", "10:30", "14:00"],
  DIAGNOSTICO: ["09:00", "15:30"],
};

function ddmm(fecha: Date): string {
  const { dia, mes } = partesART(fecha);
  return `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
}

/** Slots de los días hábiles desde mañana hasta fin del mes actual. Uno de cada cuatro ya viene ocupado. */
function generarSlots(ahora: Date) {
  const hoy = partesART(ahora);
  const ultimoDia = new Date(Date.UTC(hoy.anio, hoy.mes, 0)).getUTCDate();
  const slots: { fecha: Date; hora: string; taller: string; tipo: TipoSlot; disponible: boolean }[] = [];
  let n = 0;
  for (let dia = hoy.dia + 1; dia <= ultimoDia; dia++) {
    const { diaSemana } = partesART(fechaART(hoy.anio, hoy.mes, dia, 12));
    if (diaSemana === 0 || diaSemana === 6) continue;
    for (const taller of TALLERES) {
      for (const tipo of ["REPARACION", "DIAGNOSTICO"] as const) {
        for (const hora of HORAS[tipo]) {
          const [h, m] = hora.split(":").map(Number);
          slots.push({ fecha: fechaART(hoy.anio, hoy.mes, dia, h, m), hora, taller, tipo, disponible: n++ % 4 !== 3 });
        }
      }
    }
  }
  return slots;
}

export async function sembrar(db: PrismaClient, ahora = new Date()) {
  const hace = (dias: number, horas = 0) => new Date(ahora.getTime() - (dias * 24 + horas) * 3600_000);
  const mesActual = mesDe(ahora);
  const mesBloqueado = mesSiguiente(mesActual);
  const fechaPreferida = `18/${mesBloqueado.slice(5)}`;

  // Limpieza (orden por dependencias).
  await db.$transaction([
    db.slot.deleteMany(),
    db.evento.deleteMany(),
    db.compromiso.deleteMany(),
    db.mensaje.deleteMany(),
    db.caso.deleteMany(),
    db.vehiculo.deleteMany(),
    db.telefono.deleteMany(),
    db.cliente.deleteMany(),
    db.agendaMes.deleteMany(),
  ]);

  // Agenda.
  await db.agendaMes.createMany({
    data: [
      { mes: mesActual, habilitada: true },
      { mes: mesBloqueado, habilitada: false },
    ],
  });
  await db.slot.createMany({ data: generarSlots(ahora) });

  async function reservarPrimero(tipo: TipoSlot, taller: string, casoId: string) {
    const slot = await db.slot.findFirst({
      where: { tipo, taller, disponible: true },
      orderBy: { fecha: "asc" },
    });
    if (!slot) return null;
    return db.slot.update({ where: { id: slot.id }, data: { disponible: false, casoId } });
  }

  // ---------- 1. Caso estrella: Laura (granizo, aprobado por el seguro) ----------
  const laura = await db.caso.create({
    data: {
      tipo: "REPARACION_SINIESTRO",
      estado: "APROBADO_SEGURO",
      aseguradora: ASEGURADORA,
      nroSiniestro: "SC-2026-04817",
      cobertura: "TOTAL",
      fechaDiagnostico: hace(28),
      seguroAprobado: true,
      taller: "Taller Centro",
      fechaPreferida,
      ultimoMensajeClienteAt: hace(12, 2),
      ultimaRespuestaAt: hace(12, 1),
      createdAt: hace(35),
      vehiculo: {
        create: {
          patente: "AE123ZZ",
          marca: "Volkswagen",
          modelo: "Taos",
          version: "1.4 TSI Comfortline",
          km: 18500,
          cliente: {
            create: {
              nombre: "Laura Gómez",
              dni: "30111222",
              email: "laura.gomez@example.com",
              telefonos: { create: [{ numero: TELEFONOS_DEMO.numero1 }] },
            },
          },
        },
      },
    },
  });
  const tel1 = TELEFONOS_DEMO.numero1;
  await db.mensaje.createMany({
    data: [
      { casoId: laura.id, rol: "CLIENTE", telefono: tel1, createdAt: hace(35, 3),
        texto: "Hola, me cayó granizo en la Taos y quiero hacer la reparación por el seguro. Patente AE123ZZ, DNI 30111222. Tengo cobertura total con Seguros del Centro, siniestro SC-2026-04817." },
      { casoId: laura.id, rol: "ASESOR", telefono: tel1, createdAt: hace(35, 1),
        texto: "Hola Laura. Primero hay que hacer el diagnóstico en el taller para mandarle el presupuesto al seguro. ¿Te queda bien la semana que viene?" },
      { casoId: laura.id, rol: "CLIENTE", telefono: tel1, createdAt: hace(35),
        texto: "Sí, cualquier día a la mañana." },
      { casoId: laura.id, rol: "ASESOR", telefono: tel1, createdAt: hace(28),
        texto: "Laura, ya hicimos el diagnóstico en Taller Centro. Mandamos el presupuesto al seguro y te avisamos cuando lo aprueben." },
      { casoId: laura.id, rol: "CLIENTE", telefono: tel1, createdAt: hace(12, 3),
        texto: "Hola, ¿hay novedades del seguro?" },
      { casoId: laura.id, rol: "ASESOR", telefono: tel1, createdAt: hace(12, 2.5),
        texto: "Sí, el seguro aprobó la reparación. ¿Para cuándo te vendría bien?" },
      { casoId: laura.id, rol: "CLIENTE", telefono: tel1, createdAt: hace(12, 2),
        texto: `Si se puede, el ${fechaPreferida}.` },
      { casoId: laura.id, rol: "ASESOR", telefono: tel1, createdAt: hace(12, 1),
        texto: `Todavía no está la agenda de ${nombreMes(mesBloqueado)}. Te aviso apenas se habilite.` },
    ],
  });
  await db.evento.createMany({
    data: [
      { casoId: laura.id, tipo: "CASO_CREADO", detalle: "Siniestro por granizo informado por WhatsApp", createdAt: hace(35, 3) },
      { casoId: laura.id, tipo: "CAMBIO_ESTADO", detalle: "NUEVO → DATOS_COMPLETOS", createdAt: hace(35, 3) },
      { casoId: laura.id, tipo: "CAMBIO_ESTADO", detalle: "DATOS_COMPLETOS → DIAGNOSTICO_AGENDADO", createdAt: hace(35) },
      { casoId: laura.id, tipo: "CAMBIO_ESTADO", detalle: "DIAGNOSTICO_AGENDADO → DIAGNOSTICO_REALIZADO", createdAt: hace(28) },
      { casoId: laura.id, tipo: "CAMBIO_ESTADO", detalle: "DIAGNOSTICO_REALIZADO → APROBADO_SEGURO", createdAt: hace(12, 2.5) },
    ],
  });

  // ---------- 2. SLA vencido: Martín, mensaje sin respuesta hace 3 días ----------
  const telMartin = "5491155550111";
  const martin = await db.caso.create({
    data: {
      tipo: "REPARACION_SINIESTRO",
      estado: "DIAGNOSTICO_AGENDADO",
      aseguradora: ASEGURADORA,
      nroSiniestro: "SC-2026-05233",
      cobertura: "TERCEROS",
      taller: "Taller Norte",
      ultimoMensajeClienteAt: hace(3),
      ultimaRespuestaAt: hace(4),
      createdAt: hace(5),
      vehiculo: {
        create: {
          patente: "AD456KL", marca: "Volkswagen", modelo: "Amarok", version: "V6 Highline", km: 62000,
          cliente: {
            create: {
              nombre: "Martín Pereyra", dni: "27444555", email: "martin.pereyra@example.com",
              telefonos: { create: [{ numero: telMartin }] },
            },
          },
        },
      },
    },
  });
  const slotMartin = await reservarPrimero("DIAGNOSTICO", "Taller Norte", martin.id);
  if (slotMartin) await db.caso.update({ where: { id: martin.id }, data: { fechaTurno: slotMartin.fecha } });
  const turnoMartin = slotMartin ? `el ${ddmm(slotMartin.fecha)} a las ${slotMartin.hora}` : "la semana que viene";
  await db.mensaje.createMany({
    data: [
      { casoId: martin.id, rol: "CLIENTE", telefono: telMartin, createdAt: hace(5),
        texto: "Buenas, me chocaron de atrás la Amarok AD456KL. El seguro es Seguros del Centro, siniestro SC-2026-05233." },
      { casoId: martin.id, rol: "IA", telefono: telMartin, createdAt: hace(4),
        texto: `Listo Martín, te reservé el diagnóstico ${turnoMartin} en Taller Norte.` },
      { casoId: martin.id, rol: "CLIENTE", telefono: telMartin, createdAt: hace(3),
        texto: "Gracias. ¿Puedo dejar la camioneta el día anterior a la tarde? Entro a trabajar temprano." },
    ],
  });
  await db.evento.createMany({
    data: [
      { casoId: martin.id, tipo: "CASO_CREADO", detalle: "Choque informado por WhatsApp", createdAt: hace(5) },
      { casoId: martin.id, tipo: "CAMBIO_ESTADO", detalle: "NUEVO → DATOS_COMPLETOS", createdAt: hace(5) },
      { casoId: martin.id, tipo: "CAMBIO_ESTADO", detalle: "DATOS_COMPLETOS → DIAGNOSTICO_AGENDADO", createdAt: hace(4) },
    ],
  });

  // ---------- 3. Compromiso vencido: Carla, "llamar al cliente" ----------
  const telCarla = "5491155550112";
  const carla = await db.caso.create({
    data: {
      tipo: "REPARACION_SINIESTRO",
      estado: "DIAGNOSTICO_REALIZADO",
      aseguradora: ASEGURADORA,
      nroSiniestro: "SC-2026-05102",
      cobertura: "TOTAL_CON_FRANQUICIA",
      fechaDiagnostico: hace(6, 4),
      taller: "Taller Norte",
      ultimoMensajeClienteAt: hace(6, 3),
      ultimaRespuestaAt: hace(6, 2),
      createdAt: hace(14),
      vehiculo: {
        create: {
          patente: "AF789QR", marca: "Volkswagen", modelo: "T-Cross", version: "1.0 TSI Highline", km: 9400,
          cliente: {
            create: {
              nombre: "Carla Ríos", dni: "33222111", email: "carla.rios@example.com",
              telefonos: { create: [{ numero: telCarla }] },
            },
          },
        },
      },
    },
  });
  await db.mensaje.createMany({
    data: [
      { casoId: carla.id, rol: "CLIENTE", telefono: telCarla, createdAt: hace(6, 3),
        texto: "Hola, ¿ya tienen el diagnóstico de la T-Cross?" },
      { casoId: carla.id, rol: "ASESOR", telefono: telCarla, createdAt: hace(6, 2),
        texto: "Hola Carla, sí. Mañana te llama un asesor para contarte el presupuesto que mandamos al seguro." },
    ],
  });
  await db.compromiso.create({
    data: {
      casoId: carla.id,
      descripcion: "Llamar al cliente para informarle el presupuesto enviado al seguro",
      responsable: "ASESOR",
      venceEl: hace(5),
      createdAt: hace(6, 2),
    },
  });
  await db.evento.createMany({
    data: [
      { casoId: carla.id, tipo: "CASO_CREADO", detalle: "Siniestro informado por WhatsApp", createdAt: hace(14) },
      { casoId: carla.id, tipo: "CAMBIO_ESTADO", detalle: "DIAGNOSTICO_AGENDADO → DIAGNOSTICO_REALIZADO", createdAt: hace(6, 4) },
      { casoId: carla.id, tipo: "COMPROMISO_CREADO", detalle: "Llamar al cliente para informarle el presupuesto enviado al seguro", createdAt: hace(6, 2) },
    ],
  });

  // ---------- 4. Service común: Diego ----------
  const telDiego = "5491155550113";
  const diego = await db.caso.create({
    data: {
      tipo: "SERVICE",
      estado: "REPARACION_AGENDADA",
      taller: "Taller Norte",
      ultimoMensajeClienteAt: hace(2, 1),
      ultimaRespuestaAt: hace(2),
      createdAt: hace(2, 1),
      vehiculo: {
        create: {
          patente: "KJM482", marca: "Volkswagen", modelo: "Polo", version: "1.6 Trendline", km: 29800,
          cliente: {
            create: {
              nombre: "Diego Funes", dni: "25888999", email: "diego.funes@example.com",
              telefonos: { create: [{ numero: telDiego }] },
            },
          },
        },
      },
    },
  });
  const slotDiego = await reservarPrimero("REPARACION", "Taller Norte", diego.id);
  if (slotDiego) await db.caso.update({ where: { id: diego.id }, data: { fechaTurno: slotDiego.fecha } });
  const turnoDiego = slotDiego ? `el ${ddmm(slotDiego.fecha)} a las ${slotDiego.hora}` : "la semana que viene";
  await db.mensaje.createMany({
    data: [
      { casoId: diego.id, rol: "CLIENTE", telefono: telDiego, createdAt: hace(2, 1),
        texto: "Hola, necesito el service de los 30.000 km para el Polo KJM482. Soy Diego Funes, DNI 25888999." },
      { casoId: diego.id, rol: "IA", telefono: telDiego, createdAt: hace(2),
        texto: `Hola Diego, te reservé el service ${turnoDiego} en Taller Norte. Llevá el manual de mantenimiento.` },
    ],
  });
  await db.evento.createMany({
    data: [
      { casoId: diego.id, tipo: "CASO_CREADO", detalle: "Pedido de service por WhatsApp", createdAt: hace(2, 1) },
      { casoId: diego.id, tipo: "CAMBIO_ESTADO", detalle: "NUEVO → DATOS_COMPLETOS", createdAt: hace(2, 1) },
      { casoId: diego.id, tipo: "CAMBIO_ESTADO", detalle: "DATOS_COMPLETOS → REPARACION_AGENDADA", createdAt: hace(2) },
    ],
  });

  // ---------- 5. Caso nuevo: solo el teléfono ----------
  const telNuevo = "5491155550114";
  const nuevo = await db.caso.create({
    data: {
      tipo: "CONSULTA",
      estado: "NUEVO",
      ultimoMensajeClienteAt: hace(0, 1),
      ultimaRespuestaAt: hace(0, 0.9),
      createdAt: hace(0, 1),
      vehiculo: { create: { cliente: { create: { telefonos: { create: [{ numero: telNuevo }] } } } } },
    },
  });
  await db.mensaje.createMany({
    data: [
      { casoId: nuevo.id, rol: "CLIENTE", telefono: telNuevo, createdAt: hace(0, 1),
        texto: "Hola, ¿hacen chapa y pintura?" },
      { casoId: nuevo.id, rol: "IA", telefono: telNuevo, createdAt: hace(0, 0.9),
        texto: "Hola, sí. ¿Me pasás la patente y el modelo del auto así te busco un turno?" },
    ],
  });
  await db.evento.create({
    data: { casoId: nuevo.id, tipo: "CASO_CREADO", detalle: "Consulta por WhatsApp", createdAt: hace(0, 1) },
  });

  return { mesActual, mesBloqueado, casos: { laura: laura.id, martin: martin.id, carla: carla.id, diego: diego.id, nuevo: nuevo.id } };
}
