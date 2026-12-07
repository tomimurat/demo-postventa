// Integración contra prisma/test.db (ver vitest.config.ts): seed + reglas duras aplicadas en la base.
import { afterAll, expect, it } from "vitest";
import { cambiarEstado, pedirMes } from "../lib/casos";
import { prisma } from "../lib/db";
import { generarResumen } from "../lib/resumen";
import { sembrar } from "../prisma/sembrar";

afterAll(() => prisma.$disconnect());

it("Laura pide el mes bloqueado: lista de espera, compromiso y transición inválida registrada", async () => {
  const { mesActual, mesBloqueado, casos } = await sembrar(prisma);

  // El seed deja la agenda relativa y a Laura encontrable por patente y por DNI.
  expect((await prisma.agendaMes.findUnique({ where: { mes: mesActual } }))?.habilitada).toBe(true);
  expect((await prisma.agendaMes.findUnique({ where: { mes: mesBloqueado } }))?.habilitada).toBe(false);
  const porPatente = await prisma.vehiculo.findUnique({ where: { patente: "AE123ZZ" }, include: { casos: true } });
  const porDni = await prisma.cliente.findUnique({ where: { dni: "30111222" }, include: { vehiculos: true } });
  expect(porPatente?.casos[0].id).toBe(casos.laura);
  expect(porDni?.vehiculos[0].id).toBe(porPatente?.id);

  // Escena 3: mes no habilitado → EN_LISTA_ESPERA + compromiso (sin duplicarlo si lo pide de nuevo).
  await prisma.caso.update({ where: { id: casos.laura }, data: { slotsOfrecidos: JSON.stringify(["slot-viejo"]) } });
  const r = await pedirMes(casos.laura, mesBloqueado);
  // Los turnos ofrecidos antes de entrar en lista de espera ya no se pueden reservar.
  expect((await prisma.caso.findUniqueOrThrow({ where: { id: casos.laura } })).slotsOfrecidos).toBeNull();
  expect(r).toMatchObject({ habilitada: false, enListaEspera: true });
  await pedirMes(casos.laura, mesBloqueado);
  const laura = await prisma.caso.findUniqueOrThrow({ where: { id: casos.laura }, include: { compromisos: true } });
  expect(laura.estado).toBe("EN_LISTA_ESPERA");
  expect(laura.compromisos).toHaveLength(1);
  expect(laura.compromisos[0].descripcion).toMatch(/^Avisar cuando se habilite la agenda de /);

  // Transición inválida: se rechaza, el estado no cambia y queda el evento.
  const cambio = await cambiarEstado(casos.laura, "DIAGNOSTICO_AGENDADO", "prueba");
  expect(cambio.ok).toBe(false);
  expect((await prisma.caso.findUniqueOrThrow({ where: { id: casos.laura } })).estado).toBe("EN_LISTA_ESPERA");
  const rechazos = await prisma.evento.count({ where: { casoId: casos.laura, tipo: "TRANSICION_RECHAZADA" } });
  expect(rechazos).toBe(1);

  // Resumen IA sin red (plantilla): 3 líneas con lo pendiente, guardado con su fecha.
  process.env.DEMO_MODE = "mock";
  const { resumen, origen } = await generarResumen(casos.laura);
  expect(origen).toBe("plantilla");
  expect(resumen.split("\n").map((l) => l.split(":")[0])).toEqual(["Qué pidió", "Qué se hizo", "Qué falta"]);
  expect(resumen).toMatch(/avisar cuando se habilite la agenda/i);
  expect((await prisma.caso.findUniqueOrThrow({ where: { id: casos.laura } })).resumenIAAt).not.toBeNull();
});
