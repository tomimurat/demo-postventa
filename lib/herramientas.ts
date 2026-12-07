// Herramientas del agente (CLAUDE.md, sección "El agente"). Las usan el modo mock y el modo real:
// toda regla dura se valida acá, en el servidor, no en el prompt.
import { cambiarEstado, pedirMes } from "./casos";
import { prisma } from "./db";
import { COBERTURAS, esEstado, type TipoCaso, type TipoSlot } from "./dominio";
import { diaMes, diaSemana, hora, telefonoEnmascarado } from "./formato";
import {
  estadoTrasReserva,
  fechaART,
  mesDe,
  nombreMes,
  normalizarDni,
  normalizarPatente,
  tiposDeTurnoPermitidos,
  transicionValida,
  validarDni,
  validarPatente,
  validarSiniestro,
} from "./reglas";

/** Conversación en curso: con qué caso y desde qué teléfono. `casoId` cambia si se reconoce un caso existente. */
export type Contexto = { casoId: string; telefono: string };

const incluirFicha = {
  vehiculo: { include: { cliente: { include: { telefonos: true } } } },
  compromisos: { where: { estado: "PENDIENTE" }, orderBy: { venceEl: "asc" as const } },
  mensajes: { orderBy: { createdAt: "desc" as const }, take: 6 },
  eventos: { orderBy: { createdAt: "asc" as const } },
};

async function leerCaso(casoId: string) {
  return prisma.caso.findUniqueOrThrow({ where: { id: casoId }, include: incluirFicha });
}
type CasoLeido = Awaited<ReturnType<typeof leerCaso>>;

/** Ficha del caso tal como la ve el agente. */
export type Ficha = Awaited<ReturnType<typeof ficha>>;

export async function ficha(casoId: string) {
  const c = await leerCaso(casoId);
  const cliente = c.vehiculo?.cliente;
  return {
    casoId: c.id,
    estado: c.estado,
    tipo: c.tipo,
    cliente: { nombre: cliente?.nombre ?? null, dni: cliente?.dni ?? null, email: cliente?.email ?? null },
    vehiculo: {
      patente: c.vehiculo?.patente ?? null,
      marca: c.vehiculo?.marca ?? null,
      modelo: c.vehiculo?.modelo ?? null,
      version: c.vehiculo?.version ?? null,
      km: c.vehiculo?.km ?? null,
    },
    siniestro: {
      aseguradora: c.aseguradora,
      nroSiniestro: c.nroSiniestro,
      cobertura: c.cobertura,
      fechaDiagnostico: c.fechaDiagnostico ? diaMes(c.fechaDiagnostico) : null,
      seguroAprobado: c.seguroAprobado,
      motivo: motivoSiniestro(c),
    },
    turno: c.fechaTurno ? { fecha: `${diaSemana(c.fechaTurno)} ${diaMes(c.fechaTurno)}`, hora: hora(c.fechaTurno), taller: c.taller } : null,
    taller: c.taller,
    fechaPreferida: c.fechaPreferida,
    turnosPermitidos: esEstado(c.estado) ? tiposDeTurnoPermitidos(c.estado, c.tipo as TipoCaso) : [],
    slotsOfrecidos: c.slotsOfrecidos ? (JSON.parse(c.slotsOfrecidos) as string[]) : [],
    compromisosPendientes: c.compromisos.map((k) => ({ descripcion: k.descripcion, venceEl: diaMes(k.venceEl), responsable: k.responsable })),
    faltantes: faltantes(c),
    historialReciente: c.mensajes.reverse().map((m) => `${m.rol}: ${m.texto}`),
  };
}

/** Datos mínimos para trabajar el caso. */
function faltantes(c: CasoLeido): string[] {
  const f: string[] = [];
  if (!c.vehiculo?.cliente?.nombre) f.push("nombre");
  if (!c.vehiculo?.cliente?.dni) f.push("dni");
  if (!c.vehiculo?.patente) f.push("patente");
  return f;
}

/** "granizo" o "choque", si surge de la conversación o del historial. */
function motivoSiniestro(c: CasoLeido): string | null {
  const texto = [...c.eventos.map((e) => e.detalle), ...c.mensajes.map((m) => m.texto)].join(" ").toLowerCase();
  if (texto.includes("granizo")) return "granizo";
  if (/choc|choque/.test(texto)) return "choque";
  return null;
}

/** Caso abierto sin ningún dato del cliente: se creó al recibir un mensaje de un número desconocido. */
function esProvisorio(c: CasoLeido): boolean {
  return !c.vehiculo?.patente && !c.vehiculo?.cliente?.dni && !c.vehiculo?.cliente?.nombre;
}

// ---------- Resolución del caso por teléfono ----------

/** Caso activo más reciente del cliente dueño de ese teléfono. */
export async function casoPorTelefono(telefono: string): Promise<string | null> {
  const tel = await prisma.telefono.findUnique({
    where: { numero: telefono },
    include: { cliente: { include: { vehiculos: { include: { casos: { orderBy: { createdAt: "desc" } } } } } } },
  });
  const casos = (tel?.cliente.vehiculos ?? []).flatMap((v) => v.casos);
  casos.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return (casos.find((c) => c.estado !== "ENTREGADO") ?? casos[0])?.id ?? null;
}

/** Abre un caso nuevo para un número desconocido. Si después se reconoce un caso existente, se une a ese. */
export async function crearCasoProvisorio(telefono: string): Promise<string> {
  const caso = await prisma.caso.create({
    data: {
      tipo: "CONSULTA",
      estado: "NUEVO",
      vehiculo: { create: { cliente: { create: { telefonos: { create: [{ numero: telefono }] } } } } },
      eventos: { create: [{ tipo: "CASO_CREADO", detalle: "Primer mensaje desde un número nuevo" }] },
    },
  });
  return caso.id;
}

/** Une el caso provisorio al caso existente: mueve los mensajes y suma el teléfono a la ficha del cliente. */
async function unirAlCaso(provisorio: CasoLeido, destino: CasoLeido, telefono: string, criterio: string) {
  const clienteDestino = destino.vehiculo?.cliente;
  const reutilizados = datosConocidos(destino);
  await prisma.$transaction([
    prisma.mensaje.updateMany({ where: { casoId: provisorio.id }, data: { casoId: destino.id } }),
    ...(clienteDestino
      ? [prisma.telefono.update({ where: { numero: telefono }, data: { clienteId: clienteDestino.id } })]
      : []),
    prisma.caso.delete({ where: { id: provisorio.id } }),
    ...(provisorio.vehiculo ? [prisma.vehiculo.delete({ where: { id: provisorio.vehiculo.id } })] : []),
    ...(provisorio.vehiculo?.cliente ? [prisma.cliente.delete({ where: { id: provisorio.vehiculo.cliente.id } })] : []),
    prisma.caso.update({ where: { id: destino.id }, data: { ultimoMensajeClienteAt: provisorio.ultimoMensajeClienteAt ?? new Date() } }),
    prisma.evento.create({
      data: {
        casoId: destino.id,
        tipo: "TELEFONO_VINCULADO",
        detalle: `Se sumó ${telefonoEnmascarado(telefono)} a la ficha: se reconoció el caso por ${criterio}`,
      },
    }),
    ...(reutilizados.length
      ? [prisma.evento.create({
          data: { casoId: destino.id, tipo: "DATO_REUTILIZADO", detalle: `No se volvieron a pedir: ${reutilizados.join(", ")}` },
        })]
      : []),
  ]);
}

/** Datos que ya están en la ficha y que, sin memoria de caso, se le habrían vuelto a pedir al cliente. */
function datosConocidos(c: CasoLeido): string[] {
  const d: string[] = [];
  const cl = c.vehiculo?.cliente;
  if (cl?.nombre) d.push("nombre");
  if (cl?.dni) d.push("DNI");
  if (c.vehiculo?.modelo) d.push("modelo y versión");
  if (c.vehiculo?.km) d.push("kilometraje");
  if (c.aseguradora) d.push("aseguradora");
  if (c.nroSiniestro) d.push("n° de siniestro");
  if (c.cobertura) d.push("cobertura");
  if (c.fechaDiagnostico) d.push("diagnóstico");
  return d;
}

// ---------- buscar_caso ----------

export async function buscarCaso(
  args: { patente?: string; dni?: string; telefono?: string },
  ctx: Contexto,
) {
  let encontradoId: string | null = null;
  let criterio = "";
  if (args.patente && validarPatente(args.patente)) {
    const v = await prisma.vehiculo.findUnique({
      where: { patente: normalizarPatente(args.patente) },
      include: { casos: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (v?.casos[0]) [encontradoId, criterio] = [v.casos[0].id, `patente ${v.patente}`];
  }
  if (!encontradoId && args.dni && validarDni(args.dni)) {
    const cl = await prisma.cliente.findUnique({
      where: { dni: normalizarDni(args.dni) },
      include: { vehiculos: { include: { casos: { orderBy: { createdAt: "desc" }, take: 1 } } } },
    });
    const caso = cl?.vehiculos.flatMap((v) => v.casos)[0];
    if (caso) [encontradoId, criterio] = [caso.id, "DNI"];
  }
  if (!encontradoId && args.telefono) {
    encontradoId = await casoPorTelefono(args.telefono.replace(/\D/g, ""));
    criterio = "teléfono";
  }
  if (!encontradoId) return { encontrado: false as const, mensaje: "No hay ningún caso con esos datos." };

  let vinculado = false;
  if (encontradoId !== ctx.casoId) {
    const actual = await leerCaso(ctx.casoId);
    if (esProvisorio(actual)) {
      await unirAlCaso(actual, await leerCaso(encontradoId), ctx.telefono, criterio);
      ctx.casoId = encontradoId;
      vinculado = true;
    }
  }
  return {
    encontrado: true as const,
    vinculado,
    esCasoActual: encontradoId === ctx.casoId,
    ficha: await ficha(encontradoId),
  };
}

// ---------- actualizar_caso ----------

export type CamposCaso = {
  nombre?: string; dni?: string; email?: string;
  patente?: string; marca?: string; modelo?: string; version?: string; km?: number;
  tipo?: string; aseguradora?: string; nroSiniestro?: string; cobertura?: string; fechaPreferida?: string;
};

export async function actualizarCaso(campos: CamposCaso, ctx: Contexto) {
  const c = await leerCaso(ctx.casoId);
  const errores: string[] = [];
  const guardados: string[] = [];
  const dCliente: Record<string, string> = {};
  const dVehiculo: Record<string, string | number> = {};
  const dCaso: Record<string, string> = {};

  if (campos.nombre?.trim()) dCliente.nombre = campos.nombre.trim();
  if (campos.email?.trim()) dCliente.email = campos.email.trim();
  if (campos.dni) {
    const dni = normalizarDni(campos.dni);
    if (!validarDni(dni)) errores.push(`DNI inválido (${campos.dni}): tiene que tener 7 u 8 dígitos`);
    else {
      const otro = await prisma.cliente.findUnique({ where: { dni } });
      if (otro && otro.id !== c.vehiculo?.cliente?.id) errores.push("Ese DNI ya está en otra ficha: usar buscar_caso");
      else dCliente.dni = dni;
    }
  }
  if (campos.patente) {
    const patente = normalizarPatente(campos.patente);
    if (!validarPatente(patente)) errores.push(`Patente inválida (${campos.patente}): formatos AA123AA o ABC123`);
    else {
      const otro = await prisma.vehiculo.findUnique({ where: { patente } });
      if (otro && otro.id !== c.vehiculo?.id) errores.push("Esa patente ya está en otro caso: usar buscar_caso");
      else dVehiculo.patente = patente;
    }
  }
  for (const k of ["marca", "modelo", "version"] as const) if (campos[k]?.trim()) dVehiculo[k] = campos[k]!.trim();
  if (campos.km != null) {
    if (Number.isInteger(campos.km) && campos.km >= 0 && campos.km < 1_000_000) dVehiculo.km = campos.km;
    else errores.push(`Kilometraje inválido (${campos.km})`);
  }
  if (campos.tipo) {
    if (["REPARACION_SINIESTRO", "SERVICE", "CONSULTA"].includes(campos.tipo)) dCaso.tipo = campos.tipo;
    else errores.push(`Tipo de caso inválido (${campos.tipo})`);
  }
  if (campos.aseguradora?.trim()) dCaso.aseguradora = campos.aseguradora.trim();
  if (campos.nroSiniestro) {
    if (validarSiniestro(campos.nroSiniestro)) dCaso.nroSiniestro = campos.nroSiniestro.trim().toUpperCase();
    else errores.push(`N° de siniestro inválido (${campos.nroSiniestro}): letras, dígitos y guiones, 5 a 20 caracteres`);
  }
  if (campos.cobertura) {
    if ((COBERTURAS as readonly string[]).includes(campos.cobertura)) dCaso.cobertura = campos.cobertura;
    else errores.push(`Cobertura inválida (${campos.cobertura})`);
  }
  if (campos.fechaPreferida?.trim()) dCaso.fechaPreferida = campos.fechaPreferida.trim();

  const vehiculoId = c.vehiculo?.id;
  const clienteId = c.vehiculo?.cliente?.id;
  await prisma.$transaction([
    ...(clienteId && Object.keys(dCliente).length ? [prisma.cliente.update({ where: { id: clienteId }, data: dCliente })] : []),
    ...(vehiculoId && Object.keys(dVehiculo).length ? [prisma.vehiculo.update({ where: { id: vehiculoId }, data: dVehiculo })] : []),
    ...(Object.keys(dCaso).length ? [prisma.caso.update({ where: { id: c.id }, data: dCaso })] : []),
  ]);
  guardados.push(...Object.keys(dCliente), ...Object.keys(dVehiculo), ...Object.keys(dCaso));
  if (guardados.length) {
    await prisma.evento.create({ data: { casoId: c.id, tipo: "DATOS_ACTUALIZADOS", detalle: `Se cargó: ${guardados.join(", ")}` } });
  }

  // Con nombre, DNI y patente, el caso nuevo pasa a "datos completos".
  const actualizado = await leerCaso(c.id);
  if (actualizado.estado === "NUEVO" && faltantes(actualizado).length === 0) {
    await cambiarEstado(c.id, "DATOS_COMPLETOS", "Ficha completa");
  }
  return { ok: errores.length === 0, guardados, errores, ficha: await ficha(c.id) };
}

// ---------- cambiar_estado ----------

export async function cambiarEstadoCaso(args: { estado: string; motivo: string }, ctx: Contexto) {
  return cambiarEstado(ctx.casoId, args.estado, args.motivo);
}

// ---------- ofrecer_turnos ----------

export type SlotOfrecido = { slotId: string; fecha: string; hora: string; taller: string; dia: number };

/**
 * Slots reales y disponibles. Reglas duras: solo los tipos que permite el estado del caso
 * (nunca diagnóstico desde DIAGNOSTICO_REALIZADO) y, si el mes no está habilitado, lista de espera.
 */
export async function ofrecerTurnos(
  args: { tipo: string; mes?: string; dia?: number; cantidad?: number },
  ctx: Contexto,
) {
  const c = await leerCaso(ctx.casoId);
  const permitidos = esEstado(c.estado) ? tiposDeTurnoPermitidos(c.estado, c.tipo as TipoCaso) : [];
  if (!permitidos.includes(args.tipo as TipoSlot)) {
    await prisma.evento.create({
      data: { casoId: c.id, tipo: "REGLA_APLICADA", detalle: `Se bloqueó ofrecer turnos de ${args.tipo} en estado ${c.estado}` },
    });
    return {
      ok: false as const,
      error: `No corresponde ofrecer turnos de ${args.tipo} en estado ${c.estado}. Permitidos: ${permitidos.join(", ") || "ninguno"}.`,
    };
  }

  const ahora = new Date();
  const mes = args.mes ?? mesDe(ahora);
  const agenda = await prisma.agendaMes.findUnique({ where: { mes } });
  if (!agenda?.habilitada) {
    const r = await pedirMes(c.id, mes, ahora);
    const dia = args.dia ? `${String(args.dia).padStart(2, "0")}/${mes.slice(5)}` : undefined;
    if (r.habilitada === false && r.enListaEspera) {
      // En lista de espera, los turnos ofrecidos antes ya no valen: no se pueden reservar con un "ok".
      await prisma.caso.update({
        where: { id: c.id },
        data: { slotsOfrecidos: null, ...(dia ? { fechaPreferida: dia } : {}) },
      });
    }
    return {
      ok: true as const,
      mesHabilitado: false as const,
      mes: nombreMes(mes),
      enListaEspera: r.habilitada === false && r.enListaEspera,
      mensaje: `La agenda de ${nombreMes(mes)} todavía no está habilitada. El caso quedó en lista de espera con el compromiso de avisar.`,
    };
  }

  const [anio, m] = mes.split("-").map(Number);
  const inicioMes = fechaART(anio, m, 1);
  const finMes = fechaART(m === 12 ? anio + 1 : anio, m === 12 ? 1 : m + 1, 1);
  const desde = args.dia ? fechaART(anio, m, args.dia) : inicioMes;
  const libres = await prisma.slot.findMany({
    where: { tipo: args.tipo, disponible: true, fecha: { gte: desde > ahora ? desde : ahora, lt: finMes } },
    orderBy: { fecha: "asc" },
    take: 30,
  });
  // Un turno por día/hora, priorizando el taller del caso; como máximo `cantidad` (3 por defecto).
  const elegidos: typeof libres = [];
  for (const s of libres) {
    if (elegidos.length >= (args.cantidad ?? 3)) break;
    const mismoHorario = elegidos.find((e) => e.fecha.getTime() === s.fecha.getTime());
    if (!mismoHorario) elegidos.push(s);
    else if (c.taller && s.taller === c.taller && mismoHorario.taller !== c.taller) elegidos[elegidos.indexOf(mismoHorario)] = s;
  }
  await prisma.caso.update({ where: { id: c.id }, data: { slotsOfrecidos: JSON.stringify(elegidos.map((s) => s.id)) } });
  const slots: SlotOfrecido[] = elegidos.map((s) => ({
    slotId: s.id, fecha: `${diaSemana(s.fecha)} ${diaMes(s.fecha)}`, hora: s.hora, taller: s.taller, dia: Number(diaMes(s.fecha).slice(0, 2)),
  }));
  return { ok: true as const, mesHabilitado: true as const, mes: nombreMes(mes), slots };
}

// ---------- reservar_turno ----------

export async function reservarTurno(args: { slotId: string }, ctx: Contexto) {
  const c = await leerCaso(ctx.casoId);
  const ofrecidos: string[] = c.slotsOfrecidos ? JSON.parse(c.slotsOfrecidos) : [];
  if (!ofrecidos.includes(args.slotId)) {
    return { ok: false as const, error: "Ese turno no fue ofrecido con ofrecer_turnos: primero hay que ofrecerlo." };
  }
  const slot = await prisma.slot.findUnique({ where: { id: args.slotId } });
  if (!slot || !slot.disponible) return { ok: false as const, error: "Ese turno ya no está disponible." };

  const destino = estadoTrasReserva(slot.tipo as TipoSlot);
  if (!esEstado(c.estado) || !transicionValida(c.estado, destino, c.tipo as TipoCaso)) {
    await prisma.evento.create({
      data: { casoId: c.id, tipo: "TRANSICION_RECHAZADA", detalle: `${c.estado} → ${destino}. Motivo: reserva de turno` },
    });
    return { ok: false as const, error: `No se puede reservar un turno de ${slot.tipo} en estado ${c.estado}.` };
  }

  const tomado = await prisma.slot.updateMany({ where: { id: slot.id, disponible: true }, data: { disponible: false, casoId: c.id } });
  if (tomado.count === 0) return { ok: false as const, error: "Ese turno ya no está disponible." };
  await prisma.caso.update({ where: { id: c.id }, data: { fechaTurno: slot.fecha, taller: slot.taller, slotsOfrecidos: null } });
  await cambiarEstado(c.id, destino, `Turno reservado: ${diaMes(slot.fecha)} ${slot.hora}`);
  await prisma.evento.create({
    data: { casoId: c.id, tipo: "TURNO_RESERVADO", detalle: `${diaSemana(slot.fecha)} ${diaMes(slot.fecha)} ${slot.hora} · ${slot.taller}` },
  });
  return {
    ok: true as const,
    turno: { fecha: `${diaSemana(slot.fecha)} ${diaMes(slot.fecha)}`, hora: slot.hora, taller: slot.taller, tipo: slot.tipo },
  };
}

// ---------- crear_compromiso ----------

/** Acepta "YYYY-MM-DD", "dd/mm" o una fecha ISO completa. */
function interpretarVencimiento(valor: string, ahora: Date): Date | null {
  const dm = valor.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (dm) {
    const [d, m] = [Number(dm[1]), Number(dm[2])];
    const actual = Number(mesDe(ahora).slice(5));
    const anio = Number(mesDe(ahora).slice(0, 4)) + (m < actual ? 1 : 0);
    return fechaART(anio, m, d, 18);
  }
  const iso = valor.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return fechaART(Number(iso[1]), Number(iso[2]), Number(iso[3]), 18);
  const f = new Date(valor);
  return Number.isNaN(f.getTime()) ? null : f;
}

export async function crearCompromiso(
  args: { descripcion: string; venceEl: string; responsable: string },
  ctx: Contexto,
) {
  const venceEl = interpretarVencimiento(args.venceEl, new Date());
  if (!venceEl) return { ok: false as const, error: `Fecha de vencimiento inválida (${args.venceEl})` };
  if (!["IA", "ASESOR", "TALLER"].includes(args.responsable)) {
    return { ok: false as const, error: `Responsable inválido (${args.responsable}): IA, ASESOR o TALLER` };
  }
  const k = await prisma.compromiso.create({
    data: { casoId: ctx.casoId, descripcion: args.descripcion, venceEl, responsable: args.responsable },
  });
  await prisma.evento.create({ data: { casoId: ctx.casoId, tipo: "COMPROMISO_CREADO", detalle: args.descripcion } });
  return { ok: true as const, compromisoId: k.id, venceEl: diaMes(venceEl) };
}

// ---------- derivar_a_asesor ----------

export async function derivarAAsesor(args: { motivo: string; resumen?: string }, ctx: Contexto) {
  const f = await ficha(ctx.casoId);
  const resumen =
    args.resumen ??
    [
      `Qué pidió: ${args.motivo}`,
      `Qué se hizo: caso en estado ${f.estado}${f.turno ? `, turno ${f.turno.fecha} ${f.turno.hora}` : ""}.`,
      `Qué falta: ${f.faltantes.length ? `completar ${f.faltantes.join(", ")}` : "que un asesor responda al cliente"}.`,
    ].join("\n");
  await prisma.caso.update({ where: { id: ctx.casoId }, data: { requiereAsesor: true, resumenIA: resumen, resumenIAAt: new Date() } });
  await prisma.evento.create({ data: { casoId: ctx.casoId, tipo: "DERIVADO_ASESOR", detalle: args.motivo } });
  return { ok: true as const, resumen };
}
