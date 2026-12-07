// Modo real: el LLM (Gemini o Anthropic) decide qué herramientas llamar. Las herramientas y las reglas
// duras son las mismas que usa el modo mock (lib/herramientas.ts).
import { prisma } from "./db";
import { diaMes, diaSemana } from "./formato";
import {
  actualizarCaso,
  buscarCaso,
  cambiarEstadoCaso,
  crearCompromiso,
  derivarAAsesor,
  ficha,
  ofrecerTurnos,
  reservarTurno,
  type CamposCaso,
  type Contexto,
} from "./herramientas";
import { obtenerProveedor, type DefinicionHerramienta, type Turno } from "./llm";
import { mesDe, mesSiguiente, nombreMes } from "./reglas";

// ---------- Herramientas (JSON Schema) ----------

const HERRAMIENTAS: DefinicionHerramienta[] = [
  {
    nombre: "buscar_caso",
    descripcion:
      "Busca un caso existente por patente o DNI (y por teléfono como último recurso). Usala apenas el cliente " +
      "mencione una patente o un DNI y la ficha actual no los tenga: si el número es nuevo, el servidor une la " +
      "conversación al caso encontrado y suma el número a la ficha. Devuelve la ficha completa.",
    parametros: {
      type: "object",
      properties: {
        patente: { type: "string", description: "Patente argentina, formato AA123AA o ABC123" },
        dni: { type: "string", description: "DNI, 7 u 8 dígitos" },
        telefono: { type: "string" },
      },
    },
  },
  {
    nombre: "actualizar_caso",
    descripcion:
      "Guarda en la ficha TODOS los datos nuevos que dio el cliente, de una sola vez. El servidor valida patente, " +
      "DNI y siniestro y devuelve los errores. Con nombre, DNI y patente el caso pasa solo a DATOS_COMPLETOS.",
    parametros: {
      type: "object",
      properties: {
        campos: {
          type: "object",
          properties: {
            nombre: { type: "string" },
            dni: { type: "string" },
            email: { type: "string" },
            patente: { type: "string" },
            marca: { type: "string" },
            modelo: { type: "string" },
            version: { type: "string" },
            km: { type: "integer" },
            tipo: { type: "string", enum: ["REPARACION_SINIESTRO", "SERVICE", "CONSULTA"] },
            aseguradora: { type: "string" },
            nroSiniestro: { type: "string" },
            cobertura: { type: "string", enum: ["TOTAL", "TERCEROS", "TOTAL_CON_FRANQUICIA"] },
            fechaPreferida: { type: "string", description: "Texto libre, ej. 18/01" },
          },
        },
      },
      required: ["campos"],
    },
  },
  {
    nombre: "cambiar_estado",
    descripcion: "Cambia el estado del caso. El servidor rechaza las transiciones inválidas. Rara vez hace falta: reservar y pedir un mes ya cambian el estado.",
    parametros: {
      type: "object",
      properties: {
        estado: {
          type: "string",
          enum: ["NUEVO", "DATOS_COMPLETOS", "DIAGNOSTICO_AGENDADO", "DIAGNOSTICO_REALIZADO", "APROBADO_SEGURO",
            "REPARACION_AGENDADA", "EN_LISTA_ESPERA", "EN_TALLER", "ENTREGADO"],
        },
        motivo: { type: "string" },
      },
      required: ["estado", "motivo"],
    },
  },
  {
    nombre: "ofrecer_turnos",
    descripcion:
      "Devuelve turnos reales y libres. Es la ÚNICA fuente de turnos: nunca ofrezcas ni confirmes otro. " +
      "Usá el tipo que figura en turnosPermitidos de la ficha (el servidor rechaza los demás). Si el cliente pide " +
      "una fecha, pasá mes (YYYY-MM) y dia. Si el mes no está habilitado, el servidor anota el caso en lista de " +
      "espera y crea el compromiso de avisar: vos solo se lo contás al cliente.",
    parametros: {
      type: "object",
      properties: {
        tipo: { type: "string", enum: ["DIAGNOSTICO", "REPARACION"] },
        mes: { type: "string", description: "YYYY-MM. Por defecto, el mes actual" },
        dia: { type: "integer", description: "Día del mes pedido por el cliente" },
      },
      required: ["tipo"],
    },
  },
  {
    nombre: "reservar_turno",
    descripcion: "Reserva un turno que devolvió ofrecer_turnos (o que se le ofreció al cliente por aviso automático: slotsOfrecidos de la ficha). Usá el slotId exacto.",
    parametros: { type: "object", properties: { slotId: { type: "string" } }, required: ["slotId"] },
  },
  {
    nombre: "crear_compromiso",
    descripcion: "Registra con fecha cualquier promesa que le hagas al cliente (por ejemplo, que lo va a llamar un asesor). Sin esto, no prometas nada.",
    parametros: {
      type: "object",
      properties: {
        descripcion: { type: "string" },
        venceEl: { type: "string", description: "YYYY-MM-DD" },
        responsable: { type: "string", enum: ["IA", "ASESOR", "TALLER"] },
      },
      required: ["descripcion", "venceEl", "responsable"],
    },
  },
  {
    nombre: "derivar_a_asesor",
    descripcion: "Pasa el caso a un asesor humano cuando no podés resolverlo (reclamos, cambios de turno, dudas técnicas o del seguro). Incluí un resumen de 3 líneas: Qué pidió / Qué se hizo / Qué falta.",
    parametros: {
      type: "object",
      properties: { motivo: { type: "string" }, resumen: { type: "string" } },
      required: ["motivo"],
    },
  },
];

function ejecutor(ctx: Contexto) {
  return async (nombre: string, args: Record<string, unknown>): Promise<unknown> => {
    const s = (v: unknown) => (typeof v === "string" ? v : undefined);
    switch (nombre) {
      case "buscar_caso": {
        const r = await buscarCaso({ patente: s(args.patente), dni: s(args.dni), telefono: s(args.telefono) }, ctx);
        // Guía del siguiente paso: un caso reconocido que puede agendar recibe turnos reales del mes actual,
        // en vez de que el modelo salte a la fecha preferida (que puede estar en un mes no habilitado).
        if (r.encontrado && r.ficha.turnosPermitidos.length && !r.ficha.turno && r.ficha.estado !== "EN_LISTA_ESPERA") {
          return {
            ...r,
            siguientePaso:
              `Si el cliente quiere turno, llamá ofrecer_turnos con tipo ${r.ficha.turnosPermitidos.at(-1)} y SIN mes, y listale esos turnos.` +
              (r.ficha.fechaPreferida ? ` Mencioná la fechaPreferida ${r.ficha.fechaPreferida} solo como alternativa, sin anotarlo en lista de espera.` : ""),
          };
        }
        return r;
      }
      case "actualizar_caso":
        return actualizarCaso((args.campos ?? {}) as CamposCaso, ctx);
      case "cambiar_estado":
        return cambiarEstadoCaso({ estado: s(args.estado) ?? "", motivo: s(args.motivo) ?? "" }, ctx);
      case "ofrecer_turnos":
        return ofrecerTurnos(
          { tipo: s(args.tipo) ?? "", mes: s(args.mes), dia: typeof args.dia === "number" ? Math.trunc(args.dia) : undefined },
          ctx,
        );
      case "reservar_turno":
        return reservarTurno({ slotId: s(args.slotId) ?? "" }, ctx);
      case "crear_compromiso":
        return crearCompromiso(
          { descripcion: s(args.descripcion) ?? "", venceEl: s(args.venceEl) ?? "", responsable: s(args.responsable) ?? "" },
          ctx,
        );
      case "derivar_a_asesor":
        return derivarAAsesor({ motivo: s(args.motivo) ?? "", resumen: s(args.resumen) }, ctx);
      default:
        return { ok: false, error: `Herramienta desconocida: ${nombre}` };
    }
  };
}

// ---------- Prompt ----------

const REGLAS = `Sos el asistente de WhatsApp de postventa de una concesionaria (turnos de taller, service y reparaciones por siniestro).
Datos ficticios de demo. Respondé en español rioplatense, cordial y breve, estilo WhatsApp: 1 a 4 oraciones, sin markdown (nada de ** ni #) y sin emojis.

Reglas:
1. La ficha del caso actual va abajo. NUNCA pidas un dato que ya está en la ficha.
2. Si la ficha está vacía (número nuevo) y el cliente menciona una patente o un DNI, llamá buscar_caso ANTES de responder. Si aparece un caso, saludá con contexto y decile que sumaste este número a su ficha, así no tiene que repetir nada.
3. Si el cliente manda varios datos juntos, guardalos todos con actualizar_caso en una sola llamada, confirmá en una frase lo que registraste (modelo, patente, km, trabajo) y pedí SOLO lo que falta (de nombre, DNI y patente), en un único mensaje.
4. Saludá con contexto cuando reconozcas al cliente, por ejemplo: "Hola Laura, veo tu Taos AE123ZZ por granizo, con el diagnóstico hecho y la reparación aprobada por el seguro. ¿Agendamos la reparación?".
5. Cuando el cliente quiere un turno y no pidió una fecha, llamá ofrecer_turnos SIN mes (mes actual) y mostrale esos turnos. Listá como mucho 3, uno por línea con "• " + el campo fecha tal cual viene (por ejemplo "lun 07/12") + " · hh:mm · taller". Si la ficha tiene fechaPreferida, mencionala como alternativa ("¿o preferís el 18/01 que me habías comentado?"), pero NO digas que lo anotás en lista de espera hasta que el cliente elija esa fecha.
6. Si el cliente pide una fecha, llamá ofrecer_turnos con mes y dia. Si el mes no está habilitado, el servidor ya lo anotó en lista de espera con el compromiso: explicale que le vas a escribir apenas se habilite, sin que tenga que volver a pedirlo. Si el caso ya está en lista de espera y el mensaje es ambiguo (por ejemplo "el primero" sin turnos ofrecidos), no cambies nada: recordale que está en lista de espera.
7. Para reservar usá reservar_turno con el slotId exacto de un turno ofrecido (o de slotsOfrecidos). Nunca confirmes un turno sin que reservar_turno devuelva ok.
8. Ninguna promesa sin crear_compromiso. Si no podés resolver algo, usá derivar_a_asesor.
9. Si una herramienta devuelve un error, no lo muestres textual: explicalo en criollo o derivá.`;

function contexto(f: Awaited<ReturnType<typeof ficha>>, ahora: Date, siguienteHabilitado: boolean): string {
  const mes = mesDe(ahora);
  const sig = mesSiguiente(mes);
  return [
    `Hoy es ${diaSemana(ahora)} ${diaMes(ahora)}/${mes.slice(0, 4)}. Agenda: ${nombreMes(mes)} (${mes}) habilitada; ` +
      `${nombreMes(sig)} (${sig}) ${siguienteHabilitado ? "habilitada" : "NO habilitada todavía"}.`,
    `Ficha del caso actual (JSON):\n${JSON.stringify(f)}`,
  ].join("\n\n");
}

/** Historial reciente de la conversación de este teléfono (sin el mensaje que se está respondiendo). */
async function historialDe(ctx: Contexto, excluirDesde: Date): Promise<Turno[]> {
  const mensajes = await prisma.mensaje.findMany({
    where: { casoId: ctx.casoId, createdAt: { lt: excluirDesde } },
    orderBy: { createdAt: "desc" },
    take: 12,
  });
  return mensajes.reverse().map((m) => ({
    rol: m.rol === "CLIENTE" ? "user" : "assistant",
    texto: m.rol === "ASESOR" ? `[Asesor humano] ${m.texto}` : m.texto,
  }));
}

export async function responderReal(ctx: Contexto, texto: string, recibidoEn: Date): Promise<string[]> {
  const ahora = new Date();
  const [f, agendaSig, historial] = await Promise.all([
    ficha(ctx.casoId),
    prisma.agendaMes.findUnique({ where: { mes: mesSiguiente(mesDe(ahora)) } }),
    historialDe(ctx, recibidoEn),
  ]);
  const proveedor = obtenerProveedor();
  const { texto: crudo, llamadas, modelos } = await proveedor.conversar({
    system: `${REGLAS}\n\n${contexto(f, ahora, agendaSig?.habilitada ?? false)}`,
    historial,
    mensaje: texto,
    herramientas: HERRAMIENTAS,
    ejecutar: ejecutor(ctx),
  });
  if (process.env.NODE_ENV !== "production") {
    const usados = modelos?.join("+") ?? proveedor.modelo;
    console.log(`[agente ${proveedor.nombre}/${usados}] herramientas: ${llamadas.join(", ") || "ninguna"}`);
  }
  // WhatsApp no muestra markdown: por si el modelo igual lo usa, se quitan negritas y títulos.
  const respuesta = crudo.replace(/\*\*(.+?)\*\*/g, "$1").replace(/^#+\s*/gm, "").trim();
  if (!respuesta) throw new Error("El modelo no devolvió texto");
  return [respuesta];
}
