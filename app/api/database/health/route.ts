import { NextResponse } from "next/server";
import { getPrisma, isMssqlConfigured } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  const mssql = isMssqlConfigured();
  if (!mssql) {
    return NextResponse.json({
      mode: "firestore",
      provider: "Firebase Firestore (Preview / Cloud Mode)",
      connected: true,
      hint: 'Set DATABASE_URL="sqlserver://..." in .env on your Windows Server to activate MS SQL Server.',
    });
  }

  try {
    const prisma = getPrisma();
    await prisma.$queryRaw`SELECT 1 AS ok`;
    const [assets, employees, tickets, users, licenses, emailAccounts, ispConnections] =
      await Promise.all([
        prisma.asset.count(),
        prisma.employee.count(),
        prisma.ticket.count(),
        prisma.user.count(),
        prisma.softwareLicense.count(),
        prisma.emailAccount.count(),
        prisma.ispConnection.count(),
      ]);

    return NextResponse.json({
      mode: "mssql",
      provider: "Microsoft SQL Server (Prisma ORM)",
      connected: true,
      counts: {
        assets,
        employees,
        tickets,
        users,
        licenses,
        emailAccounts,
        ispConnections,
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        mode: "mssql",
        provider: "Microsoft SQL Server (Prisma ORM)",
        connected: false,
        error: err?.message || "Failed to connect to MS SQL Server.",
      },
      { status: 500 }
    );
  }
}
