// Adaptador Gemini (Google AI Studio, @google/genai) con function calling manual.
//
// El plan gratuito limita los pedidos por minuto POR MODELO (en gemini-3.6-flash son 5), y un mensaje con
// herramientas usa 2 o 3 pedidos. Por eso hay una lista de modelos Flash: si uno devuelve 429, queda bloqueado
// el tiempo que indica la API y se sigue con el siguiente, incluso a mitad de un bucle de herramientas
// (probado: la conversación con function calling continúa en otro modelo sin problemas).
import { GoogleGenAI, ThinkingLevel, type Content, type GenerateContentConfig, type Part } from "@google/genai";
import { MAX_VUELTAS, normalizarHistorial, type Proveedor } from "./tipos";

/** Flash estable con nivel gratuito. Se puede cambiar con GEMINI_MODEL. */
export const MODELO_GEMINI_POR_DEFECTO = "gemini-3.6-flash";
/**
 * Modelos a los que se rota cuando el anterior agota la cuota o no responde. Se puede cambiar con
 * GEMINI_MODELOS_RESPALDO. gemini-3.8-flash y 3.7-flash quedan afuera: en el plan gratuito tardaban más
 * de 25 s y terminaban en 504; estos responden en 1-2 s con pensamiento bajo.
 */
const RESPALDO_POR_DEFECTO = ["gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
/** Pensamiento bajo: para elegir herramientas alcanza y la respuesta llega en 1-2 s. */
const PENSAMIENTO = { thinkingLevel: ThinkingLevel.LOW };
/** Timeout por pedido: si un modelo no contesta, se rota al siguiente antes de que el cliente note la demora. */
const TIMEOUT_MS = 15_000;

/** Hasta cuándo (ms epoch) cada modelo está sin cuota. Vive mientras vive el proceso del servidor. */
const sinCuotaHasta = new Map<string, number>();

function modelos(): string[] {
  const principal = process.env.GEMINI_MODEL || MODELO_GEMINI_POR_DEFECTO;
  const respaldo = process.env.GEMINI_MODELOS_RESPALDO?.split(",").map((m) => m.trim()).filter(Boolean) ?? RESPALDO_POR_DEFECTO;
  return [...new Set([principal, ...respaldo])];
}

/** Errores en los que conviene probar con otro modelo: cuota (429), sobrecarga o demora (5xx, timeout). */
function esRotable(error: unknown): boolean {
  const e = error as { status?: number; message?: string; name?: string };
  return (
    e?.status === 429 || (e?.status ?? 0) >= 500 || e?.name === "AbortError" || e?.name === "TimeoutError" ||
    /RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|UNAVAILABLE|timed? ?out|aborted/i.test(String(e?.message))
  );
}

/** Cuánto bloquear el modelo: el "retry in Ns" del 429, 1 h si es la cuota diaria, 2 min si no respondió. */
function bloqueoMs(error: unknown): number {
  const msj = String((error as Error)?.message ?? "");
  if (/PerDay/i.test(msj)) return 60 * 60_000;
  if ((error as { status?: number })?.status !== 429 && !/RESOURCE_EXHAUSTED/.test(msj)) return 2 * 60_000;
  const s = msj.match(/retry in ([\d.]+)s/i)?.[1] ?? msj.match(/"retryDelay":"(\d+)s"/)?.[1];
  return (s ? Number(s) : 60) * 1000 + 1000;
}

export function crearGemini(): Proveedor {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Falta GEMINI_API_KEY en .env.local");
  const lista = modelos();
  // Timeout corto: en una demo en vivo es mejor rotar de modelo (o caer al modo sin red) que esperar.
  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: TIMEOUT_MS } });

  /** generateContent con rotación de modelos ante cuota agotada. */
  async function generar(contents: Content[], config: GenerateContentConfig) {
    let ultimoError: unknown = new Error("Todos los modelos Gemini están sin cuota o sin responder por ahora");
    for (const modelo of lista) {
      if ((sinCuotaHasta.get(modelo) ?? 0) > Date.now()) continue;
      try {
        const r = await ai.models.generateContent({ model: modelo, contents, config: { ...config, thinkingConfig: PENSAMIENTO } });
        return { r, modelo };
      } catch (error) {
        if (!esRotable(error)) throw error;
        sinCuotaHasta.set(modelo, Date.now() + bloqueoMs(error));
        if (process.env.NODE_ENV !== "production") {
          console.warn(`[gemini] ${modelo} no disponible (${(error as { status?: number })?.status ?? "timeout"}), roto al siguiente`);
        }
        ultimoError = error;
      }
    }
    throw ultimoError;
  }

  return {
    nombre: "gemini",
    modelo: lista[0],

    async conversar({ system, historial, mensaje, herramientas, ejecutar }) {
      const contents: Content[] = normalizarHistorial([...historial, { rol: "user", texto: mensaje }]).map((t) => ({
        role: t.rol === "user" ? "user" : "model",
        parts: [{ text: t.texto }],
      }));
      const tools = [{
        functionDeclarations: herramientas.map((h) => ({
          name: h.nombre,
          description: h.descripcion,
          parametersJsonSchema: h.parametros,
        })),
      }];
      const llamadas: string[] = [];
      const usados = new Set<string>();

      for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
        const { r, modelo } = await generar(contents, { systemInstruction: system, tools });
        usados.add(modelo);
        const calls = r.functionCalls ?? [];
        if (calls.length === 0) return { texto: (r.text ?? "").trim(), llamadas, modelos: [...usados] };

        // Se devuelve el contenido del modelo tal cual (incluye las thought signatures que pide la API).
        const delModelo = r.candidates?.[0]?.content;
        if (delModelo) contents.push(delModelo);
        const respuestas: Part[] = [];
        for (const c of calls) {
          const nombre = c.name ?? "";
          llamadas.push(nombre);
          let resultado: unknown;
          try {
            resultado = await ejecutar(nombre, (c.args ?? {}) as Record<string, unknown>);
          } catch (error) {
            resultado = { ok: false, error: error instanceof Error ? error.message : String(error) };
          }
          respuestas.push({ functionResponse: { id: c.id, name: nombre, response: { resultado } } });
        }
        contents.push({ role: "user", parts: respuestas });
      }
      throw new Error(`El modelo superó ${MAX_VUELTAS} vueltas de herramientas sin responder`);
    },

    async completar({ system, mensaje }) {
      const { r } = await generar([{ role: "user", parts: [{ text: mensaje }] }], { systemInstruction: system });
      return (r.text ?? "").trim();
    },
  };
}
