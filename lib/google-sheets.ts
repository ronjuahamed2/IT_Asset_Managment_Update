/**
 * Google Sheets & Drive API client utilities for Mainetti IT
 * Supports both direct OAuth v4 API and high-resilience public/shared Sheet sync
 */

export interface SheetDefinition {
  title: string;
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}

export interface GoogleDriveSpreadsheet {
  id: string;
  name: string;
  webViewLink?: string;
  modifiedTime?: string;
}

/**
 * Creates a brand new Google Spreadsheet in the user's Drive with styled sheets and data
 */
export async function createGoogleSpreadsheet(
  title: string,
  sheets: SheetDefinition[],
  accessToken: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  // 1. Create spreadsheet with specified sheets
  const requestBody = {
    properties: {
      title,
    },
    sheets: sheets.map((sheet, index) => ({
      properties: {
        sheetId: index + 100,
        title: sheet.title,
        gridProperties: {
          rowCount: Math.max(sheet.rows.length + 15, 50),
          columnCount: Math.max(sheet.headers.length + 5, 15),
          frozenRowCount: 1,
        },
      },
    })),
  };

  const createRes = await fetch("https://sheets.googleapis.com/v4/spreadsheets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(requestBody),
  });

  if (!createRes.ok) {
    const errorJson = await createRes.json().catch(() => ({}));
    throw new Error(errorJson?.error?.message || `Failed to create spreadsheet (${createRes.status})`);
  }

  const createdData = await createRes.json();
  const spreadsheetId = createdData.spreadsheetId;
  const spreadsheetUrl = createdData.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`;

  // 2. Populate header and rows for each sheet
  const dataPayload = sheets.map((sheet) => {
    const values = [
      sheet.headers,
      ...sheet.rows.map((row) =>
        row.map((val) => (val === null || val === undefined ? "" : String(val)))
      ),
    ];
    return {
      range: `'${sheet.title}'!A1`,
      values,
    };
  });

  const updateRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        valueInputOption: "USER_ENTERED",
        data: dataPayload,
      }),
    }
  );

  if (!updateRes.ok) {
    const err = await updateRes.json().catch(() => ({}));
    console.warn("Spreadsheet created, but cell population returned:", err);
  }

  return { spreadsheetId, spreadsheetUrl };
}

/**
 * List the user's existing Google Sheets from Drive
 */
export async function listGoogleSpreadsheets(accessToken: string): Promise<GoogleDriveSpreadsheet[]> {
  const query = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
  const fields = encodeURIComponent("files(id,name,webViewLink,modifiedTime)");
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&orderBy=modifiedTime%20desc&pageSize=25`;

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message || "Failed to list Google Spreadsheets");
  }

  const data = await res.json();
  return data.files || [];
}

/**
 * Read all rows from a spreadsheet tab using direct token or via proxy
 */
export async function readSpreadsheetValues(
  spreadsheetId: string,
  range: string = "A1:Z500",
  accessToken?: string | null
): Promise<{ headers: string[]; rows: string[][] }> {
  // Call server proxy route which handles both OAuth token and public CSV fallback
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  const res = await fetch("/api/sheets/fetch", {
    method: "POST",
    headers,
    body: JSON.stringify({
      sheetUrl: spreadsheetId,
      range,
    }),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || `Failed to read sheet (${res.status})`);
  }

  return {
    headers: data.headers || [],
    rows: data.rows || [],
  };
}

/**
 * Extract sheet ID from standard Google Sheets URL or return raw ID
 */
export function extractSpreadsheetId(input: string): string {
  const match = input.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return input.trim();
}

/**
 * Instant client-side CSV download helper (compatible with Google Sheets import)
 */
export function downloadCsv(filename: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]): void {
  const escapeCell = (val: string | number | boolean | null | undefined): string => {
    if (val === null || val === undefined) return "";
    const str = String(val);
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvContent = "\uFEFF" + [
    headers.map(escapeCell).join(","),
    ...rows.map((row) => row.map(escapeCell).join(",")),
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", filename.endsWith(".csv") ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generate Google Apps Script code for 2-way sync
 */
export function generateAppsScriptCode(originUrl: string = "https://your-company-domain.com", companyName: string = "Mainetti IT"): string {
  return `/**
 * ${companyName} Asset Management - Google Apps Script 2-Way Sync
 * Paste this into Google Sheets: Extensions > Apps Script > Replace code > Save
 */

const PORTAL_API_BASE = "${originUrl}";

/**
 * Custom Menu inside Google Sheets
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('${companyName} Sync')
    .addItem('Pull Hardware Assets', 'pullAssetsFromPortal')
    .addItem('Pull Staff & Employees', 'pullEmployeesFromPortal')
    .addItem('Pull Email, Duo, Cynet & VPN', 'pullEmailsFromPortal')
    .addItem('Pull IT & Network Accessories', 'pullAccessoriesFromPortal')
    .addItem('Pull Software Licenses', 'pullLicensesFromPortal')
    .addSeparator()
    .addItem('Push Current Asset Sheet to Portal', 'pushSheetToPortal')
    .addToUi();
}

function pullCollectionCsv(collectionName, label) {
  const sheet = SpreadsheetApp.getActiveSheet();
  const url = PORTAL_API_BASE + '/api/sheets/sync?collection=' + collectionName + '&format=csv';
  try {
    const response = UrlFetchApp.fetch(url);
    const csvData = Utilities.parseCsv(response.getContentText());
    if (!csvData || csvData.length === 0) {
      SpreadsheetApp.getUi().alert('Notice', 'No records found in ' + label, SpreadsheetApp.getUi().ButtonSet.OK);
      return;
    }
    sheet.clear();
    sheet.getRange(1, 1, csvData.length, csvData[0].length).setValues(csvData);
    sheet.getRange(1, 1, 1, csvData[0].length).setFontWeight("bold").setBackground("#851435").setFontColor("#FFFFFF");
    sheet.autoResizeColumns(1, csvData[0].length);
    SpreadsheetApp.getUi().alert('Success', 'Updated ' + (csvData.length - 1) + ' ' + label + ' records!', SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (err) {
    SpreadsheetApp.getUi().alert('Error', 'Failed to pull ' + label + ': ' + err.toString(), SpreadsheetApp.getUi().ButtonSet.OK);
  }
}

function pullAssetsFromPortal() { pullCollectionCsv('assets', 'Hardware Assets'); }
function pullEmployeesFromPortal() { pullCollectionCsv('employees', 'Employees'); }
function pullEmailsFromPortal() { pullCollectionCsv('email_accounts', 'Email & VPN Accounts'); }
function pullAccessoriesFromPortal() { pullCollectionCsv('accessories', 'IT Accessories'); }
function pullLicensesFromPortal() { pullCollectionCsv('licenses', 'Software Licenses'); }

/**
 * Pushes rows from the current active sheet into Firestore
 */
function pushSheetToPortal() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const data = sheet.getDataRange().getValues();
  if (data.length < 2) {
    SpreadsheetApp.getUi().alert('Notice', 'Sheet must have a header row and at least 1 data row.', SpreadsheetApp.getUi().ButtonSet.OK);
    return;
  }

  const rows = data.slice(1);
  const items = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const sn = String(r[2] || '').trim();
    const cleanSn = (!sn || ['-', 'n/a', 'na', 'none', 'null'].indexOf(sn.toLowerCase()) !== -1) ? '' : sn;
    items.push({
      name: r[1] || r[0] || 'Asset Item',
      serialNumber: cleanSn,
      category: r[3] || 'Hardware',
      status: r[4] || 'Purchased',
      location: r[5] || 'HQ',
      vendor: r[6] || 'General',
      purchaseCost: Number(r[7] || 0),
    });
  }

  try {
    UrlFetchApp.fetch(PORTAL_API_BASE + '/api/sheets/sync', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ collection: 'assets', items: items })
    });
    SpreadsheetApp.getUi().alert('Success', 'Pushed ' + items.length + ' rows to Firestore!', SpreadsheetApp.getUi().ButtonSet.OK);
  } catch (err) {
    SpreadsheetApp.getUi().alert('Error', 'Failed to push rows: ' + err.toString(), SpreadsheetApp.getUi().ButtonSet.OK);
  }
}
`;
}
