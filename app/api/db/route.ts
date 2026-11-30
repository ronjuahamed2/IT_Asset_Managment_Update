import { NextRequest, NextResponse } from "next/server";
import { isMssqlConfigured } from "@/lib/prisma";
import {
  mssqlQueryCollection,
  mssqlGetDoc,
  mssqlAddDoc,
  mssqlSetDoc,
  mssqlUpdateDoc,
  mssqlDeleteDoc,
  mssqlCommitBatch,
} from "@/lib/mssql-store";

export const dynamic = "force-dynamic";

export async function GET() {
  const mssql = isMssqlConfigured();
  return NextResponse.json({
    mode: mssql ? "mssql" : "firestore",
    provider: mssql ? "sqlserver" : "firebase-firestore",
  });
}

export async function POST(req: NextRequest) {
  if (!isMssqlConfigured()) {
    return NextResponse.json(
      {
        error:
          "MS SQL Server DATABASE_URL is not configured in environment variables.",
        mode: "firestore",
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const { action } = body;

    switch (action) {
      case "query": {
        const docs = await mssqlQueryCollection({
          collection: body.collection,
          filters: body.filters,
          orderBy: body.orderBy,
          limit: body.limit,
        });
        return NextResponse.json({ docs });
      }
      case "getDoc": {
        const doc = await mssqlGetDoc(body.collection, body.id);
        return NextResponse.json({ exists: Boolean(doc), doc });
      }
      case "addDoc": {
        const created = await mssqlAddDoc(body.collection, body.data || {}, body.id);
        return NextResponse.json({ id: created.id, doc: created });
      }
      case "setDoc": {
        const saved = await mssqlSetDoc(
          body.collection,
          body.id,
          body.data || {},
          Boolean(body.merge)
        );
        return NextResponse.json({ id: saved.id, doc: saved });
      }
      case "updateDoc": {
        const updated = await mssqlUpdateDoc(body.collection, body.id, body.data || {});
        return NextResponse.json({ id: updated.id, doc: updated });
      }
      case "deleteDoc": {
        await mssqlDeleteDoc(body.collection, body.id);
        return NextResponse.json({ success: true });
      }
      case "batch": {
        await mssqlCommitBatch(Array.isArray(body.ops) ? body.ops : []);
        return NextResponse.json({ success: true });
      }
      default:
        return NextResponse.json(
          { error: `Unknown DB action: ${String(action)}` },
          { status: 400 }
        );
    }
  } catch (err: any) {
    console.error("MS SQL API Error:", err);
    if (err?.code === "P2002") {
      return NextResponse.json(
        {
          error:
            "Duplicate record detected (e.g., identical Serial Number or Email already exists in the database). Enable 'Update existing' or ensure each record has a unique identifier.",
        },
        { status: 409 }
      );
    }
    if (err?.statusCode === 400) {
      return NextResponse.json(
        { error: err.message || "Validation failed." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: err?.message || "MS SQL database operation failed." },
      { status: 500 }
    );
  }
}
