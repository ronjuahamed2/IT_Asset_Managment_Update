import type { PrismaClient } from "@prisma/client";

declare global {
  var prismaGlobal: PrismaClient | undefined;
}

export function isMssqlConfigured(): boolean {
  const url = (process.env.DATABASE_URL || "").trim().toLowerCase();
  return url.startsWith("sqlserver://");
}

function createMockPrisma(): PrismaClient {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    count: async () => 0,
    create: async (d: any) => d?.data ?? {},
    update: async (d: any) => d?.data ?? {},
    delete: async () => ({}),
  };
  return new Proxy({} as PrismaClient, {
    get: () => noOp,
  });
}

export function getPrisma(): PrismaClient {
  if (!globalThis.prismaGlobal) {
    if (!isMssqlConfigured()) {
      globalThis.prismaGlobal = createMockPrisma();
      return globalThis.prismaGlobal;
    }
    try {
      const { PrismaClient: ClientCtor } = require("@prisma/client");
      globalThis.prismaGlobal = new ClientCtor({
        log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
      });
    } catch {
      console.warn("[AI Studio] Database not connected — using mock");
      globalThis.prismaGlobal = createMockPrisma();
    }
  }
  return globalThis.prismaGlobal;
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrisma() as any;
    const val = client[prop];
    return typeof val === "function" ? val.bind(client) : val;
  },
});

export default prisma;
