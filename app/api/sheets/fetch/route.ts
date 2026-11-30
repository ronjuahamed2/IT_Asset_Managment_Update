import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Parses raw CSV text into an array of row arrays, respecting quoted cells with commas and newlines
 */
function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const char = csvText[i];
    const nextChar = csvText[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        // Escaped quote ("")
        currentCell += '"';
        i++;
      } else {
        // Toggle quote state
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = "";
    } else if ((char === "\r" || char === "\n") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") {
        i++; // Skip \n
      }
      currentRow.push(currentCell.trim());
      // Only push non-empty rows
      if (currentRow.some((c) => c !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += char;
    }
  }

  // Final cell and row
  if (currentCell !== "" || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c !== "")) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Extracts clean Google Spreadsheet ID from any standard URL or raw string
 */
function extractSpreadsheetId(input: string): string {
  const match = input.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return input.trim();
}

/**
 * Extracts optional sheet gid (tab id) from URL
 */
function extractGid(input: string): string {
  const match = input.match(/[#&?]gid=([0-9]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return "0";
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { sheetUrl, range } = body;

    if (!sheetUrl || typeof sheetUrl !== "string") {
      return NextResponse.json(
        { error: "Please provide a valid Google Sheet URL or ID" },
        { status: 400 }
      );
    }

    const spreadsheetId = extractSpreadsheetId(sheetUrl);
    const gid = extractGid(sheetUrl);

    if (!spreadsheetId) {
      return NextResponse.json(
        { error: "Could not identify Google Spreadsheet ID from input" },
        { status: 400 }
      );
    }

    // Check if user provided an Authorization header with Bearer token
    const authHeader = req.headers.get("Authorization");
    const accessToken = authHeader?.startsWith("Bearer ")
      ? authHeader.substring(7)
      : null;

    // 1. If we have a bearer token, try Google Sheets API v4 first
    if (accessToken) {
      try {
        const cleanRange = range || "A1:Z500";
        const apiUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
          cleanRange
        )}`;
        const apiRes = await fetch(apiUrl, {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });

        if (apiRes.ok) {
          const apiData = await apiRes.json();
          const rawValues: string[][] = apiData.values || [];
          if (rawValues.length > 0) {
            return NextResponse.json({
              spreadsheetId,
              headers: rawValues[0] || [],
              rows: rawValues.slice(1) || [],
              source: "sheets_api_v4",
            });
          }
        }
      } catch (e) {
        console.warn("Sheets API v4 direct read attempt failed, falling back to CSV export:", e);
      }
    }

    // 2. Fallback to Google Sheets direct CSV export URL (works for public/shared sheets without OAuth popup constraints)
    const exportCsvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`;
    const csvRes = await fetch(exportCsvUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)",
      },
      redirect: "follow",
    });

    if (!csvRes.ok) {
      // If 404 or 403, advise user on permissions
      if (csvRes.status === 403 || csvRes.status === 401) {
        return NextResponse.json(
          {
            error:
              "Google Sheet is private. In your Google Sheet, click 'Share' in the top right, and set to 'Anyone with the link can view', or sign in with your Google account.",
          },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: `Google Sheets responded with status ${csvRes.status}. Check if the Sheet ID exists.` },
        { status: 400 }
      );
    }

    const csvText = await csvRes.text();
    // Check if Google returned an HTML login page instead of CSV
    if (csvText.includes("<html") || csvText.includes("<!DOCTYPE html>")) {
      return NextResponse.json(
        {
          error:
            "This Google Sheet is restricted. Please open the Google Sheet, click Share, and select 'Anyone with the link can view' (or Editor), or sign in with Google Account.",
        },
        { status: 403 }
      );
    }

    const parsedRows = parseCsvRows(csvText);
    if (parsedRows.length === 0) {
      return NextResponse.json(
        { error: "The spreadsheet was found, but appeared empty or contains no data rows." },
        { status: 400 }
      );
    }

    const headers = parsedRows[0];
    const rows = parsedRows.slice(1);

    return NextResponse.json({
      spreadsheetId,
      headers,
      rows,
      rowCount: rows.length,
      source: "csv_export",
    });
  } catch (err: any) {
    console.error("Sheets fetch route error:", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error fetching Google Sheet" },
      { status: 500 }
    );
  }
}
