// Adaptador Anthropic (@anthropic-ai/sdk) con bucle manual de tool use.
// Implementado pero SIN PROBAR contra la API (no hay clave en este entorno).
import Anthropic from "@anthropic-ai/sdk";
import { MAX_VUELTAS, normalizarHistorial, type Proveedor } from "./tipos";

export const MODELO_ANTHROPIC_POR_DEFECTO = "claude-sonnet-5-5";

// Fallback del lado del servidor: si el modelo rechaza un pedido, la API lo reintenta con otro modelo
// según la categoría del rechazo, dentro de la misma llamada.
const FALLBACK: { betas: Anthropic.Beta.AnthropicBeta[]; fallbacks: "default" } = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
};

type Bloque = Anthropic.Beta.BetaContentBlock;
const textoDe = (bloques: Bloque[]) =>
  bloques.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();

export function crearAnthropic(): Proveedor {
  // Sin argumentos: el SDK toma ANTHROPIC_API_KEY (o un perfil de `ant auth login`).
  const client = new Anthropic({ timeout: 30_000 });
  const modelo = process.env.ANTHROPIC_MODEL || MODELO_ANTHROPIC_POR_DEFECTO;

  return {
    nombre: "anthropic",
    modelo,

    async conversar({ system, historial, mensaje, herramientas, ejecutar }) {
      const messages: Anthropic.Beta.BetaMessageParam[] = normalizarHistorial([
        ...historial,
        { rol: "user", texto: mensaje },
      ]).map((t) => ({ role: t.rol, content: t.texto }));
      const tools: Anthropic.Beta.BetaTool[] = herramientas.map((h) => ({
        name: h.nombre,
        description: h.descripcion,
        input_schema: h.parametros as Anthropic.Beta.BetaTool.InputSchema,
      }));
      const llamadas: string[] = [];

      for (let vuelta = 0; vuelta < MAX_VUELTAS; vuelta++) {
        const r = await client.beta.messages.create({
          ...FALLBACK,
          model: modelo,
          max_tokens: 16000,
          system,
          tools,
          messages,
          output_config: { effort: "medium" },
        });
        // Rechazo de toda la cadena (modelo y fallback).
        if (r.stop_reason === "refusal") {
          return { texto: "Perdón, no puedo ayudarte con eso por acá. Le paso tu consulta a un asesor.", llamadas };
        }
        const usos = r.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
        if (r.stop_reason !== "tool_use" || usos.length === 0) return { texto: textoDe(r.content), llamadas };

        // Se devuelve el contenido completo (incluye los bloques de thinking, que deben volver sin cambios).
        messages.push({ role: "assistant", content: r.content });
        const resultados: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        for (const u of usos) {
          llamadas.push(u.name);
          try {
            const resultado = await ejecutar(u.name, u.input as Record<string, unknown>);
            resultados.push({ type: "tool_result", tool_use_id: u.id, content: JSON.stringify(resultado) });
          } catch (error) {
            resultados.push({
              type: "tool_result",
              tool_use_id: u.id,
              content: error instanceof Error ? error.message : String(error),
              is_error: true,
            });
          }
        }
        // Todos los resultados en un único mensaje de usuario.
        messages.push({ role: "user", content: resultados });
      }
      throw new Error(`El modelo superó ${MAX_VUELTAS} vueltas de herramientas sin responder`);
    },

    async completar({ system, mensaje }) {
      const r = await client.beta.messages.create({
        ...FALLBACK,
        model: modelo,
        max_tokens: 2000,
        system,
        messages: [{ role: "user", content: mensaje }],
        output_config: { effort: "low" },
      });
      return r.stop_reason === "refusal" ? "" : textoDe(r.content);
    },
  };
}
