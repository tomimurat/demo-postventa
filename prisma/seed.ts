import { PrismaClient } from "@prisma/client";
import { sembrar } from "./sembrar";

const db = new PrismaClient();

sembrar(db)
  .then(async ({ mesActual, mesBloqueado }) => {
    const slots = await db.slot.count({ where: { disponible: true } });
    console.log(`Seed listo. Agenda ${mesActual} habilitada (${slots} slots libres), ${mesBloqueado} bloqueada.`);
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
