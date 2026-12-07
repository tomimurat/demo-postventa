// Adaptador del simulador: traduce HTTP ⇄ agente. No tiene lógica de negocio.
import { atender, descripcionModo } from "@/lib/agente";
import { prisma } from "@/lib/db";
import { mesDe, mesSiguiente, nombreMes } from "@/lib/reglas";

/** Conversación de un teléfono (incluye los mensajes automáticos que le llegaron). */
export async function GET(request: Request) {
  const telefono = new URL(request.url).searchParams.get("telefono")?.replace(/\D/g, "");
  if (!telefono) return Response.json({ error: "Falta el teléfono" }, { status: 400 });
  const mensajes = await prisma.mensaje.findMany({
    where: { telefono },
    orderBy: { createdAt: "asc" },
    select: { id: true, rol: true, texto: true, createdAt: true },
  });
  // Datos del guion que dependen de la fecha (agenda relativa): "enero", "18/01".
  const bloqueado = mesSiguiente(mesDe(new Date()));
  const guion = { mesBloqueado: nombreMes(bloqueado), diaPreferido: `18/${bloqueado.slice(5)}` };
  return Response.json({ mensajes, ...descripcionModo(), guion });
}

export async function POST(request: Request) {
  const cuerpo = (await request.json().catch(() => null)) as { telefono?: unknown; texto?: unknown } | null;
  if (typeof cuerpo?.telefono !== "string" || typeof cuerpo?.texto !== "string" || !cuerpo.texto.trim()) {
    return Response.json({ error: "Se esperaba { telefono, texto }" }, { status: 400 });
  }
  try {
    const r = await atender({ telefono: cuerpo.telefono, texto: cuerpo.texto });
    return Response.json(r);
  } catch (error) {
    console.error(error);
    return Response.json({ error: "No se pudo procesar el mensaje" }, { status: 500 });
  }
}
