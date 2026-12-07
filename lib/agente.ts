// Agente de postventa: una única función para cualquier canal. /api/chat (simulador) solo traduce
// entrada y salida; un canal nuevo (por ejemplo WhatsApp) usaría esta misma función.
import { responderReal } from "./agente-real";
import { prisma } from "./db";
import { casoPorTelefono, crearCasoProvisorio, derivarAAsesor, type Contexto } from "./herramientas";
import { obtenerProveedor, proveedorConfigurado, proveedorDisponible } from "./llm";
import { responderMock } from "./mock";

export type Modo = "mock" | "real";

/**
 * Modo con el que se va a responder: DEMO_MODE=mock fuerza el guion sin red. En modo real hace falta la
 * credencial del proveedor (LLM_PROVIDER=gemini|anthropic); si no está, se responde con el mock.
 */
export function modo(): Modo {
  return process.env.DEMO_MODE !== "mock" && proveedorDisponible() ? "real" : "mock";
}

/** Para mostrar en pantalla: "Gemini · gemini-…" o "Sin red". */
export function descripcionModo(): { modo: Modo; proveedor?: string; modelo?: string } {
  if (modo() === "mock") return { modo: "mock" };
  try {
    const p = obtenerProveedor();
    return { modo: "real", proveedor: p.nombre, modelo: p.modelo };
  } catch {
    return { modo: "real", proveedor: proveedorConfigurado() };
  }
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
  let usado: Modo = modo();
  let respuestas: string[];
  try {
    if (usado === "real") {
      const { slotsOfrecidos: slotsAntes } = await prisma.caso.findUniqueOrThrow({ where: { id: casoId }, select: { slotsOfrecidos: true } });
      try {
        respuestas = await responderReal(ctx, limpio, ahora);
      } catch (error) {
        // Respaldo: si el proveedor falla (red, límite de uso, clave), este mensaje lo responde el guion.
        console.error("Modo real falló, respondo con el modo sin red:", error);
        // Si la IA llegó a ofrecer turnos que el cliente nunca vio, el mock no tiene que poder reservarlos.
        if (ctx.casoId === casoId) await prisma.caso.update({ where: { id: casoId }, data: { slotsOfrecidos: slotsAntes } });
        await prisma.evento.create({
          data: { casoId: ctx.casoId, tipo: "MODO_RESPALDO", detalle: `El proveedor de IA falló: ${resumenError(error)}` },
        });
        usado = "mock";
        respuestas = await responderMock(ctx, limpio);
      }
    } else {
      respuestas = await responderMock(ctx, limpio);
    }
  } catch (error) {
    console.error("Error del agente:", error);
    await derivarAAsesor({ motivo: "Error al procesar el mensaje" }, ctx).catch(() => {});
    respuestas = ["Perdón, tuve un problema para procesar tu mensaje. Ya se lo pasé a un asesor, que te va a responder por acá."];
  }

  for (const r of respuestas) {
    await prisma.mensaje.create({ data: { casoId: ctx.casoId, rol: "IA", texto: r, telefono: tel } });
  }
  await prisma.caso.update({ where: { id: ctx.casoId }, data: { ultimaRespuestaAt: new Date() } });
  return { casoId: ctx.casoId, respuestas, modo: usado };
}

function resumenError(error: unknown): string {
  const texto = error instanceof Error ? error.message : String(error);
  return texto.replace(/key=[^&\s]+/gi, "key=***").slice(0, 160);
}
