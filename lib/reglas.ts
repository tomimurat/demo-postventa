// Reglas de negocio puras (sin base de datos). Las valida el servidor, no el prompt.
import { ESTADOS, type Estado, type TipoCaso, type TipoSlot } from "./dominio";

// ---------- Hora argentina (UTC-3 fijo, sin horario de verano) ----------

const OFFSET_ART_MS = 3 * 60 * 60 * 1000;

/** Construye un instante a partir de una fecha y hora de Argentina. `mes` va de 1 a 12. */
export function fechaART(anio: number, mes: number, dia: number, hora = 0, minuto = 0): Date {
  return new Date(Date.UTC(anio, mes - 1, dia, hora, minuto) + OFFSET_ART_MS);
}

/** Partes de calendario de un instante, vistas en hora argentina. */
export function partesART(fecha: Date) {
  const d = new Date(fecha.getTime() - OFFSET_ART_MS);
  return {
    anio: d.getUTCFullYear(),
    mes: d.getUTCMonth() + 1,
    dia: d.getUTCDate(),
    hora: d.getUTCHours(),
    minuto: d.getUTCMinutes(),
    diaSemana: d.getUTCDay(), // 0 = domingo
  };
}

// ---------- Validación y normalización de datos ----------

export function normalizarPatente(valor: string): string {
  return valor.toUpperCase().replace(/[\s.\-]/g, "");
}

/** Formatos válidos: Mercosur `AA123AA` y anterior `ABC123`. */
export function validarPatente(valor: string): boolean {
  return /^([A-Z]{2}\d{3}[A-Z]{2}|[A-Z]{3}\d{3})$/.test(normalizarPatente(valor));
}

export function normalizarDni(valor: string): string {
  return valor.replace(/\D/g, "");
}

export function validarDni(valor: string): boolean {
  return /^\d{7,8}$/.test(normalizarDni(valor));
}

/** Letras, dígitos y guiones, de 5 a 20 caracteres. */
export function validarSiniestro(valor: string): boolean {
  return /^[A-Za-z0-9-]{5,20}$/.test(valor.trim());
}

// ---------- Máquina de estados ----------

const TRANSICIONES: Record<Estado, Estado[]> = {
  NUEVO: ["DATOS_COMPLETOS"],
  DATOS_COMPLETOS: ["DIAGNOSTICO_AGENDADO"],
  DIAGNOSTICO_AGENDADO: ["DIAGNOSTICO_REALIZADO"],
  DIAGNOSTICO_REALIZADO: ["APROBADO_SEGURO"],
  APROBADO_SEGURO: ["REPARACION_AGENDADA", "EN_LISTA_ESPERA"],
  EN_LISTA_ESPERA: ["REPARACION_AGENDADA"],
  REPARACION_AGENDADA: ["EN_TALLER"],
  EN_TALLER: ["ENTREGADO"],
  ENTREGADO: [],
};

/** Transiciones extra según el tipo de caso: un service no pasa por diagnóstico ni seguro. */
const ATAJOS: Partial<Record<TipoCaso, Partial<Record<Estado, Estado[]>>>> = {
  SERVICE: { DATOS_COMPLETOS: ["REPARACION_AGENDADA"] },
};

export function transicionValida(desde: Estado, hacia: Estado, tipo?: TipoCaso): boolean {
  if (TRANSICIONES[desde].includes(hacia)) return true;
  return Boolean(tipo && ATAJOS[tipo]?.[desde]?.includes(hacia));
}

const indice = (e: Estado) => ESTADOS.indexOf(e);

/** Regla dura: desde DIAGNOSTICO_REALIZADO en adelante nunca se ofrecen slots de diagnóstico. */
export function puedeOfrecerDiagnostico(estado: Estado, tipo?: TipoCaso): boolean {
  if (tipo === "SERVICE") return false;
  return indice(estado) < indice("DIAGNOSTICO_REALIZADO");
}

export function puedeOfrecerReparacion(estado: Estado, tipo?: TipoCaso): boolean {
  if (tipo === "SERVICE") return estado === "DATOS_COMPLETOS" || estado === "REPARACION_AGENDADA";
  return ["APROBADO_SEGURO", "EN_LISTA_ESPERA", "REPARACION_AGENDADA"].includes(estado);
}

export function tiposDeTurnoPermitidos(estado: Estado, tipo?: TipoCaso): TipoSlot[] {
  const tipos: TipoSlot[] = [];
  if (puedeOfrecerDiagnostico(estado, tipo)) tipos.push("DIAGNOSTICO");
  if (puedeOfrecerReparacion(estado, tipo)) tipos.push("REPARACION");
  return tipos;
}

export function estadoTrasReserva(tipoSlot: TipoSlot): Estado {
  return tipoSlot === "DIAGNOSTICO" ? "DIAGNOSTICO_AGENDADO" : "REPARACION_AGENDADA";
}

// ---------- Agenda por mes ----------

const NOMBRES_MES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

/** "YYYY-MM" del instante dado, en hora argentina. */
export function mesDe(fecha: Date): string {
  const { anio, mes } = partesART(fecha);
  return `${anio}-${String(mes).padStart(2, "0")}`;
}

export function mesSiguiente(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

export function nombreMes(mes: string): string {
  return NOMBRES_MES[Number(mes.split("-")[1]) - 1];
}

export type ResultadoPedidoMes =
  | { habilitada: true }
  | {
      habilitada: false;
      nuevoEstado: "EN_LISTA_ESPERA";
      compromiso: { descripcion: string; responsable: "IA"; venceEl: Date };
    };

/**
 * Regla dura: si el mes pedido no está habilitado, el caso pasa a lista de espera
 * y queda el compromiso de avisar. El compromiso vence a los 7 días corridos.
 */
export function evaluarPedidoDeMes(mes: string, habilitada: boolean, ahora: Date): ResultadoPedidoMes {
  if (habilitada) return { habilitada: true };
  return {
    habilitada: false,
    nuevoEstado: "EN_LISTA_ESPERA",
    compromiso: {
      descripcion: `Avisar cuando se habilite la agenda de ${nombreMes(mes)}`,
      responsable: "IA",
      venceEl: new Date(ahora.getTime() + 7 * 24 * 60 * 60 * 1000),
    },
  };
}

// ---------- SLA y compromisos ----------

export const SLA_HORAS_HABILES = 2;
const INICIO_JORNADA = 9;
const FIN_JORNADA = 18;

/** Horas hábiles (lunes a viernes, 9 a 18, hora argentina) entre dos instantes. No contempla feriados. */
export function horasHabilesEntre(desde: Date, hasta: Date): number {
  if (hasta <= desde) return 0;
  let total = 0;
  const p = partesART(desde);
  let dia = fechaART(p.anio, p.mes, p.dia);
  while (dia < hasta) {
    const { anio, mes, dia: d, diaSemana } = partesART(dia);
    if (diaSemana !== 0 && diaSemana !== 6) {
      const inicio = Math.max(desde.getTime(), fechaART(anio, mes, d, INICIO_JORNADA).getTime());
      const fin = Math.min(hasta.getTime(), fechaART(anio, mes, d, FIN_JORNADA).getTime());
      if (fin > inicio) total += fin - inicio;
    }
    dia = fechaART(anio, mes, d + 1);
  }
  return total / (60 * 60 * 1000);
}

/** Hay un mensaje del cliente sin responder y pasaron más de 2 horas hábiles. */
export function slaVencido(
  caso: { ultimoMensajeClienteAt: Date | null; ultimaRespuestaAt: Date | null },
  ahora: Date,
): boolean {
  const { ultimoMensajeClienteAt: cliente, ultimaRespuestaAt: respuesta } = caso;
  if (!cliente) return false;
  if (respuesta && respuesta >= cliente) return false;
  return horasHabilesEntre(cliente, ahora) > SLA_HORAS_HABILES;
}

export function compromisoVencido(c: { estado: string; venceEl: Date }, ahora: Date): boolean {
  return c.estado === "PENDIENTE" && c.venceEl < ahora;
}
