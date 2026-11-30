import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/firebase";
import { collection, getDocs, addDoc, serverTimestamp, query, limit } from "firebase/firestore";
import { isMssqlConfigured } from "@/lib/prisma";
import { mssqlQueryCollection, mssqlAddDoc } from "@/lib/mssql-store";

export const dynamic = "force-dynamic";

function toCsvString(headers: string[], rows: (string | number)[][]): string {
  const escapeCell = (val: string | number | null | undefined): string => {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(","),
    ...rows.map((row) => row.map(escapeCell).join(",")),
  ];
  return lines.join("\r\n");
}

/**
 * GET: Export collection to CSV or JSON for Google Sheets consumption
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawTarget = searchParams.get("collection") || "assets";
    const target = rawTarget === "software" ? "licenses" : rawTarget;
    const format = searchParams.get("format") || "json";

    const allowed = ["assets", "employees", "tickets", "departments", "locations", "licenses", "vendors", "email_accounts", "accessories", "isp_connections", "isp_downtime_logs", "sim_cards", "sim_bills"];
    if (!allowed.includes(target)) {
      return NextResponse.json({ error: `Invalid collection. Allowed: ${allowed.join(", ")}` }, { status: 400 });
    }

    let items: any[] = [];
    if (isMssqlConfigured()) {
      items = await mssqlQueryCollection({ collection: target, limit: 1000 });
    } else {
      const q = query(collection(db, target), limit(1000));
      const snap = await getDocs(q);
      items = snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    }

    if (format === "csv") {
      let headers: string[] = [];
      let rows: (string | number)[][] = [];

      if (target === "assets") {
        headers = ["ID", "Asset Name", "Serial Number", "Category", "Sister Concern", "Status", "Location", "Host Name", "IP Address", "MAC Address", "Rack / Uplink Port", "Vendor", "Purchase Cost", "Purchase Date", "Warranty Expiry", "Notes"];
        rows = items.map((a: any) => [
          a.id,
          a.name || "",
          a.serialNumber || "",
          a.category || "",
          a.sisterConcern || "",
          a.status || "",
          a.location || "",
          a.hostName || "",
          a.ipAddress || "",
          a.macAddress || "",
          a.rackPort || "",
          a.vendor || "",
          Number(a.purchaseCost || 0),
          a.purchaseDate || "",
          a.warrantyExpiry || "",
          a.notes || "",
        ]);
      } else if (target === "employees") {
        headers = ["ID", "Employee ID", "Name", "Email", "Phone", "Designation", "Department", "Location", "Status"];
        rows = items.map((e: any) => [
          e.id,
          e.employeeId || "",
          e.name || "",
          e.email || "",
          e.phone || "",
          e.designation || "",
          e.department || "",
          e.location || "",
          e.status || "",
        ]);
      } else if (target === "tickets") {
        headers = ["ID", "Ticket Number", "Title", "Category", "Priority", "Status", "Requester", "Requester Email", "Assigned To"];
        rows = items.map((t: any) => [
          t.id,
          t.ticketNumber || t.id.slice(0, 8),
          t.title || "",
          t.category || "",
          t.priority || "",
          t.status || "",
          t.requesterName || "",
          t.requesterEmail || "",
          t.assignedTo || "Unassigned",
        ]);
      } else if (target === "licenses") {
        headers = ["ID", "Software Name", "License Key", "Compliance", "Seats Used", "Max Seats", "Annual Cost", "Expiry Date"];
        rows = items.map((l: any) => [
          l.id,
          l.name || "",
          l.licenseKey || "",
          l.complianceStatus || "Compliant",
          Array.isArray(l.assignedUsers) ? l.assignedUsers.length : Number(l.installations || 0),
          Number(l.maxInstallations || 0),
          Number(l.cost || 0),
          l.expiryDate || "",
        ]);
      } else if (target === "email_accounts") {
        headers = ["ID", "Email", "Display Name", "Provider", "Status", "Duo MFA", "Cynet Security", "FortiClient VPN", "Hardware Token"];
        rows = items.map((m: any) => [
          m.id,
          m.email || "",
          m.displayName || "",
          m.provider || "",
          m.accountStatus || "",
          m.duoStatus || "",
          m.cynetStatus || m.signetStatus || "",
          m.vpnStatus || "Not Enrolled",
          m.hardwareTokenType || "None",
        ]);
      } else if (target === "accessories") {
        headers = ["ID", "Item Name", "SKU", "Category", "Location", "Total Qty", "Issued Qty", "Available Qty", "Unit Cost"];
        rows = items.map((x: any) => [
          x.id,
          x.name || "",
          x.sku || "",
          x.category || "",
          x.location || "",
          Number(x.totalQty || 0),
          Number(x.issuedQty || 0),
          Math.max(0, Number(x.totalQty || 0) - Number(x.issuedQty || 0)),
          Number(x.unitCost || 0),
        ]);
      } else if (target === "isp_connections") {
        headers = ["ID", "ISP Provider", "Label", "Sister Concern", "Location", "Role", "Type", "Bandwidth", "Public IP", "Circuit ID", "Router MAC", "Start Date", "Renewal Date", "Monthly Cost", "Status", "NOC Phone"];
        rows = items.map((c: any) => [
          c.id,
          c.providerName || "",
          c.connectionLabel || "",
          c.sisterConcern || "",
          c.location || "",
          c.role || "",
          c.connectionType || "",
          c.bandwidth || "",
          c.publicIp || "",
          c.circuitId || "",
          c.routerMac || "",
          c.startDate || "",
          c.contractExpiry || "",
          Number(c.monthlyCost || 0),
          c.status || "Active",
          c.nocPhone || "",
        ]);
      } else if (target === "isp_downtime_logs") {
        headers = ["ID", "ISP Provider", "Label", "Sister Concern", "Location", "Started At", "Restored At", "Duration (Min)", "Status", "Cause", "ISP Ticket"];
        rows = items.map((l: any) => [
          l.id,
          l.providerName || "",
          l.connectionLabel || "",
          l.sisterConcern || "",
          l.location || "",
          l.startedAt || "",
          l.restoredAt || "",
          Number(l.durationMinutes || 0),
          l.status || "Ongoing",
          l.cause || "",
          l.ispTicketNo || "",
        ]);
      } else {
        headers = ["ID", "Name"];
        rows = items.map((item: any) => [item.id, item.name || ""]);
      }

      const csvData = toCsvString(headers, rows);
      return new NextResponse(csvData, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="itam_${target}.csv"`,
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    return NextResponse.json({
      collection: target,
      count: items.length,
      items,
    }, {
      headers: {
        "Access-Control-Allow-Origin": "*",
      }
    });
  } catch (err: any) {
    console.error("Sheets sync GET error:", err);
    return NextResponse.json({ error: err?.message || "Failed to fetch data for Google Sheets" }, { status: 500 });
  }
}

/**
 * POST: Ingest rows sent from Google Apps Script or direct sync into Firebase Firestore
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { collection: targetCol, items, secretKey } = body;

    const expectedSecret = process.env.SHEETS_WEBHOOK_SECRET;
    if (expectedSecret && secretKey !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized webhook secretKey." }, { status: 401 });
    }

    if (!targetCol || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Payload must contain 'collection' and an array of 'items'" },
        { status: 400 }
      );
    }

    const target = targetCol === "software" ? "licenses" : targetCol;
    const allowed = ["assets", "employees", "tickets", "departments", "locations", "licenses", "vendors", "email_accounts", "accessories", "isp_connections", "isp_downtime_logs", "sim_cards", "sim_bills"];
    if (!allowed.includes(target)) {
      return NextResponse.json({ error: `Invalid collection: ${targetCol}` }, { status: 400 });
    }

    const useMssql = isMssqlConfigured();
    let insertedCount = 0;
    for (const item of items) {
      const cleanData: Record<string, any> = { ...item };
      delete cleanData.id;
      cleanData.syncSource = "Google Sheets Webhook";

      if (useMssql) {
        const nowIso = new Date().toISOString();
        cleanData.createdAt = nowIso;
        cleanData.updatedAt = nowIso;
        await mssqlAddDoc(target, cleanData);
      } else {
        cleanData.createdAt = serverTimestamp();
        cleanData.updatedAt = serverTimestamp();
        await addDoc(collection(db, target), cleanData);
      }
      insertedCount++;
    }

    return NextResponse.json({
      success: true,
      message: `Successfully synchronized ${insertedCount} records into ${useMssql ? "MS SQL" : "Firebase"} ${target}`,
      insertedCount,
    });
  } catch (err: any) {
    console.error("Sheets sync POST error:", err);
    return NextResponse.json({ error: err?.message || "Failed to process sync request" }, { status: 500 });
  }
}

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    },
  });
}
