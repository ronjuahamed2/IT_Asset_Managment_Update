import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs } from "firebase/firestore";
import { isMssqlConfigured } from "@/lib/prisma";
import { mssqlExportAll } from "@/lib/mssql-store";

export const dynamic = "force-dynamic";

const collectionsToExport = [
  "sister_concerns",
  "categories",
  "departments",
  "locations",
  "vendors",
  "users",
  "employees",
  "assets",
  "software_licenses",
  "licenses",
  "maintenance",
  "support_logs",
  "tickets",
  "asset_history",
  "asset_audits",
  "handover_slips",
  "email_accounts",
  "accessories",
  "accessory_logs",
  "isp_connections",
  "isp_downtime_logs",
  "sim_cards",
  "sim_bills",
  "settings",
];

export async function GET(_req: NextRequest) {
  try {
    let backup: Record<string, any[]> = {};

    if (isMssqlConfigured()) {
      backup = await mssqlExportAll();
    } else {
      for (const colName of collectionsToExport) {
        try {
          const snap = await getDocs(collection(db, colName));
          backup[colName] = snap.docs.map((doc) => {
            const data = doc.data();
            const serializedData: Record<string, any> = { id: doc.id };
            for (const [key, value] of Object.entries(data)) {
              if (value && typeof value === "object" && typeof (value as any).toDate === "function") {
                serializedData[key] = (value as any).toDate().toISOString();
              } else {
                serializedData[key] = value;
              }
            }
            return serializedData;
          });
        } catch (colErr: any) {
          console.info(`Skipped optional collection ${colName}:`, colErr?.code || colErr?.message || "unavailable");
          backup[colName] = [];
        }
      }
    }

    const jsonString = JSON.stringify(
      {
        version: "2.0",
        engine: isMssqlConfigured() ? "mssql" : "firestore",
        exportedAt: new Date().toISOString(),
        system: "Mainetti IT Asset Management System",
        data: backup,
      },
      null,
      2
    );

    return new NextResponse(jsonString, {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="mainetti_backup_${new Date().toISOString().split("T")[0]}.json"`,
      },
    });
  } catch (err: any) {
    console.error("Backup export error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to export database backup" },
      { status: 500 }
    );
  }
}
