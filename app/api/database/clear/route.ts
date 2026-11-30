import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, deleteDoc, doc, setDoc, getDoc } from "firebase/firestore";
import { getPrisma, isMssqlConfigured } from "@/lib/prisma";
import { mssqlClearOperationalData } from "@/lib/mssql-store";

export const dynamic = "force-dynamic";

const collectionsToClear = [
  "assets",
  "employees",
  "tickets",
  "departments",
  "locations",
  "vendors",
  "maintenance",
  "licenses",
  "software_licenses",
  "support_logs",
  "asset_history",
  "asset_audits",
  "handover_slips",
  "email_accounts",
  "accessories",
  "accessory_logs",
  "isp_connections",
  "isp_downtime_logs",
  "sim_bills",
  "sim_cards",
];

const DEFAULT_SUPER_ADMIN = "ronjuahamed24@gmail.com";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { confirmation, requesterEmail, requesterUid } = body;

    const email = (requesterEmail || "").toLowerCase().trim();
    let isAuthorizedAdmin = email === DEFAULT_SUPER_ADMIN;

    if (!isAuthorizedAdmin && requesterUid) {
      if (isMssqlConfigured()) {
        try {
          const prisma = getPrisma();
          const u = await prisma.user.findUnique({ where: { id: requesterUid } });
          isAuthorizedAdmin = u?.role === "Admin";
        } catch (err) {
          console.warn("Notice checking MS SQL admin role:", err);
        }
      } else {
        try {
          const userDoc = await getDoc(doc(db, "users", requesterUid));
          if (userDoc.exists()) {
            const userData = userDoc.data();
            isAuthorizedAdmin = userData.role === "Admin";
          }
        } catch (authCheckErr) {
          console.warn("Notice checking user admin role:", authCheckErr);
        }
      }
    }

    if (!isAuthorizedAdmin) {
      return NextResponse.json(
        {
          error:
            "Access Denied: Only system administrators (Admin) are authorized to reset or clear the database.",
        },
        { status: 403 }
      );
    }

    if (confirmation !== "CLEAR_DATABASE") {
      return NextResponse.json(
        { error: "Confirmation keyword mismatch. Pass 'confirmation': 'CLEAR_DATABASE'." },
        { status: 400 }
      );
    }

    if (isMssqlConfigured()) {
      const report = await mssqlClearOperationalData();
      return NextResponse.json({
        success: true,
        engine: "mssql",
        message: "MS SQL Server database has been completely cleared and reset to fresh state by Admin.",
        report,
      });
    }

    const report: Record<string, number> = {};
    for (const colName of collectionsToClear) {
      try {
        const colRef = collection(db, colName);
        const snap = await getDocs(colRef);
        report[colName] = snap.docs.length;
        for (const d of snap.docs) {
          await deleteDoc(doc(db, colName, d.id));
        }
      } catch (err: any) {
        console.error(`Error deleting collection ${colName}:`, err);
      }
    }

    await setDoc(doc(db, "settings", "default"), {
      companyName: "Mainetti IT",
      portalSubtitle: "IT Portal",
      divisionName: "Enterprise Technology & Infrastructure",
      currency: "BDT",
      dateFormat: "MM/DD/YYYY",
      timezone: "UTC",
      emailNotifications: true,
      lowStockAlerts: true,
      maintenanceMode: false,
      autoBackup: true,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      engine: "firestore",
      message: "Database has been completely cleared and reset to fresh state by Admin.",
      report,
    });
  } catch (err: any) {
    console.error("Database clear error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to clear database" },
      { status: 500 }
    );
  }
}
