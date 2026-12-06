// Textos y colores para mostrar los valores internos en pantalla.
import { ESTADOS } from "@/lib/dominio";

export const ESTADO: Record<string, { texto: string; clase: string }> = {
  NUEVO: { texto: "Nuevo", clase: "bg-zinc-100 text-zinc-700 ring-zinc-300" },
  DATOS_COMPLETOS: { texto: "Datos completos", clase: "bg-sky-50 text-sky-800 ring-sky-200" },
  DIAGNOSTICO_AGENDADO: { texto: "Diagnóstico agendado", clase: "bg-indigo-50 text-indigo-800 ring-indigo-200" },
  DIAGNOSTICO_REALIZADO: { texto: "Diagnóstico realizado", clase: "bg-violet-50 text-violet-800 ring-violet-200" },
  APROBADO_SEGURO: { texto: "Aprobado por el seguro", clase: "bg-teal-50 text-teal-800 ring-teal-200" },
  REPARACION_AGENDADA: { texto: "Turno agendado", clase: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  EN_LISTA_ESPERA: { texto: "Lista de espera", clase: "bg-amber-50 text-amber-800 ring-amber-200" },
  EN_TALLER: { texto: "En taller", clase: "bg-blue-50 text-blue-800 ring-blue-200" },
  ENTREGADO: { texto: "Entregado", clase: "bg-zinc-50 text-zinc-500 ring-zinc-200" },
};

export const TIPO_CASO: Record<string, string> = {
  REPARACION_SINIESTRO: "Reparación por siniestro",
  SERVICE: "Service",
  CONSULTA: "Consulta",
};

export const COBERTURA: Record<string, string> = {
  TOTAL: "Todo riesgo",
  TERCEROS: "Terceros",
  TOTAL_CON_FRANQUICIA: "Todo riesgo con franquicia",
};

export const ROL: Record<string, string> = { CLIENTE: "Cliente", IA: "Asistente IA", ASESOR: "Asesor" };

export const RESPONSABLE: Record<string, string> = { IA: "Asistente IA", ASESOR: "Asesor", TALLER: "Taller" };

export const EVENTO: Record<string, string> = {
  CASO_CREADO: "Caso creado",
  CAMBIO_ESTADO: "Cambio de estado",
  TRANSICION_RECHAZADA: "Transición rechazada",
  COMPROMISO_CREADO: "Compromiso creado",
  COMPROMISO_CUMPLIDO: "Compromiso cumplido",
  TURNO_RESERVADO: "Turno reservado",
  DERIVADO_ASESOR: "Derivado a asesor",
  DATO_REUTILIZADO: "Datos reutilizados",
  DATOS_ACTUALIZADOS: "Datos cargados",
  TELEFONO_VINCULADO: "Número nuevo reconocido",
  AVISO_AUTOMATICO: "Aviso automático enviado",
  REGLA_APLICADA: "Regla aplicada",
};

/** Reemplaza los nombres internos de estado ("NUEVO → DATOS_COMPLETOS") por su texto. */
export function legible(texto: string): string {
  return ESTADOS.reduce((t, e) => t.replaceAll(e, ESTADO[e].texto), texto);
}
