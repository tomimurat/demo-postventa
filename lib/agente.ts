// Agente de postventa: una única función para cualquier canal. /api/chat (simulador) solo traduce
// entrada y salida; un canal nuevo (por ejemplo WhatsApp) usaría esta misma función.
import { prisma } from "./db";
import { casoPorTelefono, crearCasoProvisorio, derivarAAsesor, type Contexto } from "./herramientas";
import { responderMock } from "./mock";

export type Modo = "mock" | "real";

/**
 * Modo con el que se responde de verdad. DEMO_MODE=mock usa el guion sin red.
 * Hasta la etapa 4 (tool use con Claude) siempre se responde con el guion, así que la etiqueta dice "mock".
 */
export function modo(): Modo {
  const modoRealDisponible = false; // etapa 4
  return modoRealDisponible && process.env.DEMO_MODE !== "mock" && process.env.ANTHROPIC_API_KEY ? "real" : "mock";
}

export async function atender({ telefono, texto }: { telefono: string; texto: string }) {
  const tel = telefono.replace(/\D/g, "");
  const limpio = texto.trim().slice(0, 1000);
  if (!tel || !limpio) throw new Error("Faltan el teléfono o el texto");

  const casoId = (await casoPorTelefono(tel)) ?? (await crearCasoProvisorio(tel));
  const ahora = new Date();
  await prisma.$transaction([
    prisma.mensaje.create({ data: { casoId, rol: "CLIENTE", texto: limpio, telefono: tel, createdAt: ahora } }),
    prisma.caso.update({ where: { id: casoId }, data: { ultimoMensajeClienteAt: ahora } }),
  ]);

  // El contexto puede cambiar de caso si se reconoce al cliente por patente o DNI.
  const ctx: Contexto = { casoId, telefono: tel };
  let respuestas: string[];
  try {
    // Etapa 4: si modo() === "real", acá va el bucle de tool use con las mismas herramientas.
    respuestas = await responderMock(ctx, limpio);
  } catch (error) {
    console.error("Error del agente:", error);
    await derivarAAsesor({ motivo: "Error al procesar el mensaje" }, ctx).catch(() => {});
    respuestas = ["Perdón, tuve un problema para procesar tu mensaje. Ya se lo pasé a un asesor, que te va a responder por acá."];
  }

  for (const r of respuestas) {
    await prisma.mensaje.create({ data: { casoId: ctx.casoId, rol: "IA", texto: r, telefono: tel } });
  }
  await prisma.caso.update({ where: { id: ctx.casoId }, data: { ultimaRespuestaAt: new Date() } });
  return { casoId: ctx.casoId, respuestas, modo: modo() };
}
