// Elige el proveedor según LLM_PROVIDER (gemini por defecto).
import { crearAnthropic } from "./anthropic";
import { crearGemini } from "./gemini";
import type { Proveedor } from "./tipos";

export type NombreProveedor = "gemini" | "anthropic";

export function proveedorConfigurado(): NombreProveedor {
  return process.env.LLM_PROVIDER === "anthropic" ? "anthropic" : "gemini";
}

/** ¿Hay credenciales para el proveedor elegido? Si no, el agente usa el modo sin red. */
export function proveedorDisponible(): boolean {
  if (proveedorConfigurado() === "gemini") return Boolean(process.env.GEMINI_API_KEY);
  // El SDK de Anthropic también puede tomar un perfil de `ant auth login`; con la clave alcanza para la demo.
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

let cache: Proveedor | null = null;
export function obtenerProveedor(): Proveedor {
  const nombre = proveedorConfigurado();
  if (!cache || cache.nombre !== nombre) cache = nombre === "anthropic" ? crearAnthropic() : crearGemini();
  return cache;
}

export type { DefinicionHerramienta, Proveedor, Turno } from "./tipos";
