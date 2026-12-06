// "Reiniciar demo": vuelve a cargar el seed (datos ficticios). Solo para la demo.
import { prisma } from "@/lib/db";
import { sembrar } from "@/prisma/sembrar";

export async function POST() {
  const r = await sembrar(prisma);
  return Response.json({ ok: true, mesActual: r.mesActual, mesBloqueado: r.mesBloqueado });
}
