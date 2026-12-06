// Modo demo sin red (DEMO_MODE=mock): entiende los mensajes con reglas fijas y usa las MISMAS
// herramientas que el modo real, así que la base y el panel se comportan igual en los dos modos.
import {
  actualizarCaso,
  buscarCaso,
  derivarAAsesor,
  ficha,
  ofrecerTurnos,
  reservarTurno,
  type CamposCaso,
  type Contexto,
  type Ficha,
  type SlotOfrecido,
} from "./herramientas";
import { mesDe, normalizarPatente, partesART, validarPatente } from "./reglas";

// ---------- Extracción de datos del mensaje ----------

const MODELOS = ["T-Cross", "Taos", "Nivus", "Polo", "Virtus", "Amarok", "Gol", "Vento", "Tiguan", "Saveiro"];
const MESES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};
const NO_PATENTE = new Set(["KMS", "DEL", "LOS", "LAS", "CON", "POR", "QUE", "UNA", "MAS", "DNI"]);
const SALUDO = /^(hola|buenas|buen d[ií]a|buenos d[ií]as|buenas tardes|buenas noches)\b/i;

export type Extraccion = {
  patente?: string;
  dni?: string;
  km?: number;
  modelo?: string;
  tipo?: "SERVICE" | "REPARACION_SINIESTRO";
  nombre?: string;
  fecha?: { dia: number; mes: number };
  /** "el 18", sin mes: se resuelve con la ficha o el calendario. */
  diaSuelto?: number;
  confirma: boolean;
  eleccion?: number;
  pideAsesor: boolean;
};

export function extraer(texto: string): Extraccion {
  const t = texto.trim();
  const e: Extraccion = { confirma: false, pideAsesor: false };

  // Patente: primero formato Mercosur (AA123AA), después el anterior (ABC123).
  const mercosur = t.match(/\b([a-z]{2}[\s-]?\d{3}[\s-]?[a-z]{2})\b/i);
  const vieja = t.match(/\b([a-z]{3}[\s-]?\d{3})\b/i);
  for (const m of [mercosur, vieja]) {
    if (!m) continue;
    const p = normalizarPatente(m[1]);
    if (validarPatente(p) && !NO_PATENTE.has(p.slice(0, 3))) { e.patente = p; break; }
  }

  // DNI: con la palabra "DNI" adelante o un número de 7-8 dígitos (con o sin puntos) que no sea kilometraje.
  const conEtiqueta = t.match(/dni\D{0,5}(\d{1,2}\.?\d{3}\.?\d{3})\b/i);
  const suelto = t.match(/\b(\d{1,2}\.\d{3}\.\d{3}|\d{7,8})\b(?!\s*(?:km|kms|kil))/i);
  const dni = (conEtiqueta ?? suelto)?.[1];
  if (dni) e.dni = dni.replace(/\D/g, "");

  const km = t.match(/(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*(?:km|kms|kil[oó]metros)\b/i);
  if (km) e.km = Number(km[1].replace(/\./g, ""));

  const modelo = MODELOS.find((m) => new RegExp(`\\b${m.replace("-", "[- ]?")}\\b`, "i").test(t));
  if (modelo) e.modelo = modelo;

  if (/\b(service|mantenimiento)\b/i.test(t)) e.tipo = "SERVICE";
  else if (/\b(granizo|choque|chocaron|choqu[ée]|siniestro|chapa)\b/i.test(t)) e.tipo = "REPARACION_SINIESTRO";

  // Nombre: "soy / me llamo / mi nombre es Juan Pérez", o "Juan Pérez, DNI ..." al principio del mensaje.
  // Sin flag "i": las mayúsculas iniciales son las que distinguen un nombre propio.
  const PALABRA = "[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+";
  const nombre =
    t.match(new RegExp(`\\b(?:[Ss]oy|[Mm]e llamo|[Mm]i nombre es)\\s+(${PALABRA}(?:\\s+${PALABRA}){0,2})`)) ??
    t.match(new RegExp(`^(${PALABRA}(?:\\s+${PALABRA}){1,2})\\s*(?:,|\\.|-|\\s+[Dd][Nn][Ii]\\b)`));
  if (nombre && !SALUDO.test(nombre[1]) && !/^(Soy|Me|Mi)\b/.test(nombre[1])) e.nombre = nombre[1];

  const dm = t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  const deMes = t.match(/\b(\d{1,2})\s+de\s+([a-z]+)/i);
  if (dm) e.fecha = { dia: Number(dm[1]), mes: Number(dm[2]) };
  else if (deMes && MESES[deMes[2].toLowerCase()]) e.fecha = { dia: Number(deMes[1]), mes: MESES[deMes[2].toLowerCase()] };
  if (e.fecha && (e.fecha.dia < 1 || e.fecha.dia > 31 || e.fecha.mes < 1 || e.fecha.mes > 12)) e.fecha = undefined;
  if (!e.fecha) {
    const suelto = t.match(/\b(?:el|para el|d[ií]a)\s+(\d{1,2})\b(?!\s*(?:\/|de\b|km|kms|mil|\.\d))/i);
    if (suelto && Number(suelto[1]) >= 1 && Number(suelto[1]) <= 31) e.diaSuelto = Number(suelto[1]);
  }

  e.confirma =
    /^\s*(s[ií]|dale|ok|okey|perfecto|de una|genial|bueno|listo|confirmo)\b/i.test(t) ||
    /\b(reserv[aá]lo|reserv[aá]melo|lo reservo|reserv[aá]|confirm[aá]lo)\b/i.test(t);
  if (/^\s*1\s*$|\b(primer[oa]?|opci[oó]n 1)\b/i.test(t)) e.eleccion = 0;
  else if (/^\s*2\s*$|\b(segund[oa]|opci[oó]n 2)\b/i.test(t)) e.eleccion = 1;
  else if (/^\s*3\s*$|\b(tercer[oa]?|opci[oó]n 3)\b/i.test(t)) e.eleccion = 2;

  e.pideAsesor = /\b(asesor|humano|una persona|reclamo|queja|hablar con alguien)\b/i.test(t);
  return e;
}

// ---------- Textos ----------

const primerNombre = (f: Ficha) => f.cliente.nombre?.split(" ")[0] ?? "";
const vehiculoTexto = (f: Ficha) =>
  [f.vehiculo.modelo ?? "vehículo", f.vehiculo.patente].filter(Boolean).join(" ");

function trabajo(f: Ficha, tipoSlot: string): string {
  if (f.tipo === "SERVICE") return "el service";
  return tipoSlot === "DIAGNOSTICO" ? "el diagnóstico" : "la reparación";
}

function listaSlots(slots: SlotOfrecido[]): string {
  return slots.map((s) => `• ${s.fecha} · ${s.hora} · ${s.taller}`).join("\n");
}

function saludoConContexto(f: Ficha, numeroNuevo: boolean): string {
  const t = f.turno;
  const frases: Record<string, string> = {
    APROBADO_SEGURO: ", con el diagnóstico hecho y la reparación aprobada por el seguro",
    DIAGNOSTICO_REALIZADO: ", con el diagnóstico hecho y esperando la aprobación del seguro",
    DIAGNOSTICO_AGENDADO: t ? `, con el diagnóstico agendado para el ${t.fecha} a las ${t.hora}` : "",
    REPARACION_AGENDADA: t ? `, con turno el ${t.fecha} a las ${t.hora} en ${t.taller}` : "",
    EN_LISTA_ESPERA: f.fechaPreferida ? `, en lista de espera para el ${f.fechaPreferida}` : ", en lista de espera",
    EN_TALLER: ", que está en el taller",
  };
  const motivo = f.siniestro.motivo ? ` por ${f.siniestro.motivo}` : f.tipo === "SERVICE" ? " para el service" : "";
  const nombre = primerNombre(f);
  return (
    `Hola${nombre ? ` ${nombre}` : ""}, veo tu ${vehiculoTexto(f)}${motivo}${frases[f.estado] ?? ""}.` +
    (numeroNuevo ? " Ya sumé este número a tu ficha, así no tenés que repetir ningún dato." : "")
  );
}

function acuseDeDatos(f: Ficha, campos: CamposCaso): string {
  const partes: string[] = [];
  if (campos.modelo || campos.patente) partes.push(`tu ${vehiculoTexto(f)}`);
  if (campos.km != null) partes.push(`con ${campos.km.toLocaleString("es-AR")} km`);
  if (campos.tipo === "SERVICE") partes.push("para el service");
  if (campos.tipo === "REPARACION_SINIESTRO") partes.push("por el siniestro");
  return partes.length ? `Ya registré ${partes.join(" ")}.` : "Gracias, ya lo anoté.";
}

function listarFaltantes(faltantes: string[]): string {
  const nombres = faltantes.map((f) => ({ nombre: "nombre", dni: "DNI", patente: "patente" })[f] ?? f);
  return nombres.length > 1 ? `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}` : nombres[0];
}

// ---------- Respuesta ----------

export async function responderMock(ctx: Contexto, texto: string): Promise<string[]> {
  let f = await ficha(ctx.casoId);
  const e = extraer(texto);
  const saludoInicial = SALUDO.test(texto);

  // 1. Número desconocido que trae patente o DNI: buscar el caso antes de preguntar nada.
  let reconocido = false;
  if (f.faltantes.length === 3 && (e.patente || e.dni)) {
    const r = await buscarCaso({ patente: e.patente, dni: e.dni }, ctx);
    if (r.encontrado && r.vinculado) {
      f = r.ficha;
      reconocido = true;
    }
  }

  // 2. Guardar todo lo nuevo que vino en el mensaje (sin pisar lo que ya está en la ficha).
  const campos: CamposCaso = {};
  if (e.patente && !f.vehiculo.patente) campos.patente = e.patente;
  if (e.dni && !f.cliente.dni) campos.dni = e.dni;
  if (e.nombre && !f.cliente.nombre) campos.nombre = e.nombre;
  if (e.modelo && !f.vehiculo.modelo) Object.assign(campos, { modelo: e.modelo, marca: "Volkswagen" });
  if (e.km != null && e.km !== f.vehiculo.km) campos.km = e.km;
  if (e.tipo && f.tipo === "CONSULTA") campos.tipo = e.tipo;

  let recienCompleto = false;
  if (Object.keys(campos).length) {
    const estadoAntes = f.estado;
    const r = await actualizarCaso(campos, ctx);
    f = r.ficha;
    if (r.errores.length) return [`Hay un dato que no pude validar: ${r.errores[0].split(":")[0]}. ¿Me lo pasás de nuevo?`];
    recienCompleto = estadoAntes === "NUEVO" && f.estado === "DATOS_COMPLETOS";
  }

  // 3. Si falta algo, pedir SOLO lo que falta, en un único mensaje.
  if (f.faltantes.length) {
    const hola = saludoInicial || Object.keys(campos).length ? "¡Hola! " : "";
    const acuse = Object.keys(campos).length ? `${acuseDeDatos(f, campos)} ` : "";
    return [`${hola}${acuse}Para completar la ficha solo me falta tu ${listarFaltantes(f.faltantes)}.`];
  }

  const fecha = e.fecha ?? (e.diaSuelto ? resolverDia(e.diaSuelto, f) : undefined);
  let intro = "";
  if (reconocido) intro = `${saludoConContexto(f, true)} `;
  else if (recienCompleto) intro = `Gracias, ${primerNombre(f)}. Tu ficha quedó completa. `;
  else if (saludoInicial && !fecha) intro = `${saludoConContexto(f, false)} `;

  if (e.pideAsesor) return [await derivar(ctx, texto, intro)];
  if (fecha) return [await pedirFecha(ctx, f, fecha, intro)];
  if (f.slotsOfrecidos.length && (e.confirma || e.eleccion != null)) return [await reservar(ctx, f, e.eleccion, intro)];
  return [await ofrecerSegunEstado(ctx, f, intro)];
}

/** "el 18": el mes de la fecha preferida si coincide el día; si no, este mes si todavía no pasó, o el siguiente. */
function resolverDia(dia: number, f: Ficha): { dia: number; mes: number } {
  const pref = f.fechaPreferida?.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (pref && Number(pref[1]) === dia) return { dia, mes: Number(pref[2]) };
  const hoy = partesART(new Date());
  return { dia, mes: dia > hoy.dia ? hoy.mes : (hoy.mes % 12) + 1 };
}

async function derivar(ctx: Contexto, motivo: string, intro = ""): Promise<string> {
  await derivarAAsesor({ motivo }, ctx);
  return `${intro}Le paso tu consulta a un asesor que sigue el caso, con todo el historial: te va a responder por acá sin que tengas que repetir nada.`;
}

async function ofrecerSegunEstado(ctx: Contexto, f: Ficha, intro: string): Promise<string> {
  if (f.estado === "EN_LISTA_ESPERA") {
    const espera = intro ? "" : `Tu caso sigue en lista de espera${f.fechaPreferida ? ` para el ${f.fechaPreferida}` : ""}. `;
    return `${intro}${espera}Apenas se habilite la agenda te escribo con el turno, no hace falta que vuelvas a pedirlo.`;
  }
  if ((f.estado === "REPARACION_AGENDADA" || f.estado === "DIAGNOSTICO_AGENDADO") && f.turno) {
    const turno = intro ? "" : `Tenés turno el ${f.turno.fecha} a las ${f.turno.hora} en ${f.turno.taller}. `;
    return `${intro}${turno}Si necesitás cambiarlo, avisame.`;
  }
  if (f.turnosPermitidos.length === 0) return derivar(ctx, "Consulta sobre el estado del caso", intro);

  const tipo = f.turnosPermitidos.includes("REPARACION") ? "REPARACION" : "DIAGNOSTICO";
  const r = await ofrecerTurnos({ tipo }, ctx);
  if (!r.ok) return derivar(ctx, r.error, intro);
  if (!r.mesHabilitado || r.slots.length === 0) {
    return `${intro}Este mes ya no me quedan turnos para ${trabajo(f, tipo)}. Decime qué fecha te queda bien y lo vemos.`;
  }
  const pregunta = intro ? `¿Agendamos ${trabajo(f, tipo)}? Tengo estos turnos:` : `Para ${trabajo(f, tipo)} tengo estos turnos:`;
  const cierre = f.fechaPreferida
    ? `¿Te sirve alguno, o preferís el ${f.fechaPreferida} que me habías comentado?`
    : "¿Cuál te queda mejor? Si preferís otro día, decime la fecha.";
  return `${intro}${pregunta}\n${listaSlots(r.slots)}\n${cierre}`;
}

async function pedirFecha(ctx: Contexto, f: Ficha, fecha: { dia: number; mes: number }, intro: string): Promise<string> {
  const ahora = new Date();
  const [anioActual, mesActual] = mesDe(ahora).split("-").map(Number);
  const anio = fecha.mes < mesActual ? anioActual + 1 : anioActual;
  const mes = `${anio}-${String(fecha.mes).padStart(2, "0")}`;
  const ddmm = `${String(fecha.dia).padStart(2, "0")}/${String(fecha.mes).padStart(2, "0")}`;

  if (f.turnosPermitidos.length === 0) return derivar(ctx, `Pide turno para el ${ddmm}`, intro);
  const tipo = f.turnosPermitidos.includes("REPARACION") ? "REPARACION" : "DIAGNOSTICO";
  const r = await ofrecerTurnos({ tipo, mes, dia: fecha.dia }, ctx);
  if (!r.ok) return derivar(ctx, r.error, intro);

  if (!r.mesHabilitado) {
    if (!r.enListaEspera) return derivar(ctx, `Pide el ${ddmm}, pero la agenda de ${r.mes} no está habilitada`, intro);
    return (
      `${intro}La agenda de ${r.mes} todavía no está habilitada. Ya te anoté en la lista de espera para el ${ddmm} ` +
      `y quedó registrado el compromiso de avisarte: apenas se habilite te escribo con el turno, no hace falta que vuelvas a pedirlo.`
    );
  }
  if (r.slots.length === 0) return `${intro}No me quedan turnos desde el ${ddmm} en ${r.mes}. ¿Te sirve otra fecha?`;
  const encabezado = r.slots[0].dia === fecha.dia ? `El ${ddmm} tengo:` : `El ${ddmm} no tengo lugar. Lo más cercano:`;
  return `${intro}${encabezado}\n${listaSlots(r.slots)}\n¿Cuál te reservo?`;
}

async function reservar(ctx: Contexto, f: Ficha, eleccion: number | undefined, intro: string): Promise<string> {
  if (eleccion == null && f.slotsOfrecidos.length > 1) {
    return `${intro}¿Cuál de los turnos te reservo? Decime el primero, el segundo o el tercero.`;
  }
  const slotId = f.slotsOfrecidos[eleccion ?? 0];
  if (!slotId) return `${intro}Ese turno no estaba en la lista. ¿Me decís cuál de los que te pasé?`;
  const r = await reservarTurno({ slotId }, ctx);
  if (!r.ok) return `${intro}${r.error} ¿Querés que te busque otro?`;
  const nombre = primerNombre(f);
  return `${intro}Listo${nombre ? `, ${nombre}` : ""}: te reservé ${trabajo(f, r.turno.tipo)} para el ${r.turno.fecha} a las ${r.turno.hora} en ${r.turno.taller}. Te esperamos.`;
}
