import { NextRequest, NextResponse } from "next/server";
import { isMssqlConfigured, getPrisma } from "@/lib/prisma";
import { mssqlImportAll } from "@/lib/mssql-store";

export const dynamic = "force-dynamic";

const DEFAULT_SUPER_ADMIN = "ronjuahamed24@gmail.com";

export async function POST(req: NextRequest) {
  if (!isMssqlConfigured()) {
    return NextResponse.json(
      {
        error:
          "MS SQL Server is not active. Configure DATABASE_URL=\"sqlserver://...\" in .env first.",
      },
      { status: 400 }
    );
  }

  try {
    const body = await req.json();
    const { backup, requesterEmail, requesterUid } = body || {};
    const dataMap = backup?.data && typeof backup.data === "object" ? backup.data : backup;

    if (!dataMap || typeof dataMap !== "object") {
      return NextResponse.json(
        { error: "Invalid JSON backup file structure." },
        { status: 400 }
      );
    }

    const email = (requesterEmail || "").toLowerCase().trim();
    let isAuthorizedAdmin = email === DEFAULT_SUPER_ADMIN;
    if (!isAuthorizedAdmin && requesterUid) {
      try {
        const prisma = getPrisma();
        const u = await prisma.user.findUnique({ where: { id: requesterUid } });
        isAuthorizedAdmin = u?.role === "Admin";
      } catch {
        // ignore if users table is still empty prior to import
      }
    }

    if (!isAuthorizedAdmin) {
      return NextResponse.json(
        { error: "Access Denied: Only Administrators can import database backups." },
        { status: 403 }
      );
    }

    const result = await mssqlImportAll(dataMap);
    return NextResponse.json({
      success: true,
      imported: result.imported,
      errors: result.errors.slice(0, 25),
      totalErrors: result.errors.length,
    });
  } catch (err: any) {
    console.error("MS SQL Import Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to import backup into MS SQL Server." },
      { status: 500 }
    );
  }
}
