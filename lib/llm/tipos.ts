// Capa de proveedor de LLM intercambiable (LLM_PROVIDER=gemini|anthropic).
// Cada adaptador traduce a su API; las herramientas y las reglas son las mismas para todos.

/** Declaración de una herramienta con JSON Schema estándar. */
export type DefinicionHerramienta = {
  nombre: string;
  descripcion: string;
  parametros: Record<string, unknown>;
};

/** Turno previo de la conversación, ya en texto. */
export type Turno = { rol: "user" | "assistant"; texto: string };

export type Ejecutor = (nombre: string, args: Record<string, unknown>) => Promise<unknown>;

export interface Proveedor {
  readonly nombre: "gemini" | "anthropic";
  readonly modelo: string;
  /** Bucle de function calling: llama herramientas hasta que el modelo responde con texto. */
  conversar(args: {
    system: string;
    historial: Turno[];
    mensaje: string;
    herramientas: DefinicionHerramienta[];
    ejecutar: Ejecutor;
  }): Promise<{ texto: string; llamadas: string[]; modelos?: string[] }>;
  /** Una sola respuesta de texto, sin herramientas (por ejemplo, el resumen del caso). */
  completar(args: { system: string; mensaje: string }): Promise<string>;
}

/** Tope de vueltas del bucle de herramientas: evita bucles infinitos si el modelo se traba. */
export const MAX_VUELTAS = 8;

/** Junta turnos seguidos del mismo rol y garantiza que el historial empiece por el usuario. */
export function normalizarHistorial(historial: Turno[]): Turno[] {
  const out: Turno[] = [];
  for (const t of historial) {
    const ultimo = out.at(-1);
    if (ultimo && ultimo.rol === t.rol) ultimo.texto += `\n${t.texto}`;
    else out.push({ ...t });
  }
  while (out[0]?.rol === "assistant") out.shift();
  return out;
}
