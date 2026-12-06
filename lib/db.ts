import { PrismaClient } from "@prisma/client";

// Una sola instancia, también con la recarga en caliente de `next dev`.
const globalParaPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalParaPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalParaPrisma.prisma = prisma;
