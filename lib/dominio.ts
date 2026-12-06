// Fuente de verdad de los valores que en la base se guardan como strings.

export const ESTADOS = [
  "NUEVO",
  "DATOS_COMPLETOS",
  "DIAGNOSTICO_AGENDADO",
  "DIAGNOSTICO_REALIZADO",
  "APROBADO_SEGURO",
  "REPARACION_AGENDADA",
  "EN_LISTA_ESPERA",
  "EN_TALLER",
  "ENTREGADO",
] as const;
export type Estado = (typeof ESTADOS)[number];

export const TIPOS_CASO = ["REPARACION_SINIESTRO", "SERVICE", "CONSULTA"] as const;
export type TipoCaso = (typeof TIPOS_CASO)[number];

export const COBERTURAS = ["TOTAL", "TERCEROS", "TOTAL_CON_FRANQUICIA"] as const;
export type Cobertura = (typeof COBERTURAS)[number];

export const ROLES_MENSAJE = ["CLIENTE", "IA", "ASESOR"] as const;
export type RolMensaje = (typeof ROLES_MENSAJE)[number];

export const RESPONSABLES = ["IA", "ASESOR", "TALLER"] as const;
export type Responsable = (typeof RESPONSABLES)[number];

export const ESTADOS_COMPROMISO = ["PENDIENTE", "CUMPLIDO", "VENCIDO"] as const;
export type EstadoCompromiso = (typeof ESTADOS_COMPROMISO)[number];

export const TIPOS_SLOT = ["DIAGNOSTICO", "REPARACION"] as const;
export type TipoSlot = (typeof TIPOS_SLOT)[number];

export const TALLERES = ["Taller Centro", "Taller Norte"] as const;

export function esEstado(valor: string): valor is Estado {
  return (ESTADOS as readonly string[]).includes(valor);
}
