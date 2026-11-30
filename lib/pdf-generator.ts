import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface PdfAssetItem {
  name: string;
  assetTag?: string;
  hostName?: string;
  serialNumber?: string;
  category?: string;
  status?: string;
  location?: string;
}

export interface PdfLicenseItem {
  name: string;
  licenseKey?: string;
  expiryDate?: string;
}

export interface PdfAccessoryItem {
  name: string;
  sku?: string;
  category?: string;
  quantity: number;
  notes?: string;
}

export interface PdfEmployeeInfo {
  name: string;
  employeeId?: string;
  department?: string;
  designation?: string;
  email?: string;
}

export interface PdfEmailSecurityProfile {
  email?: string;
  accountStatus?: string;
  duoMethod?: string;
  duoStatus?: string;
  cynetPolicy?: string;
  cynetStatus?: string;
  signetStatus?: string;
  vpnProfile?: string;
  vpnStatus?: string;
  hardwareTokenType?: string;
  hardwareTokenSerial?: string;
}

const BRAND_RGB: [number, number, number] = [133, 20, 53]; // #851435 Mainetti Burgundy
const SLATE_900: [number, number, number] = [15, 23, 42];
const SLATE_600: [number, number, number] = [71, 85, 105];
const BORDER_GRAY: [number, number, number] = [203, 213, 225];
const BG_LIGHT: [number, number, number] = [248, 250, 252];

function safeText(val: unknown, fallback = ""): string {
  if (val === null || val === undefined || val === "") return fallback;
  return String(val);
}

function getAfterTableY(doc: jsPDF, fallbackY: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof last?.finalY === "number" ? last.finalY : fallbackY;
}

function drawHeaderAndEmployeeBox(
  doc: jsPDF,
  companyName: string,
  subtitle: string,
  employee: PdfEmployeeInfo,
  dateLabel: string,
  refText?: string
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Company Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(...BRAND_RGB);
  doc.text(companyName.toUpperCase(), pageWidth / 2, 16, { align: "center" });

  // Subtitle
  doc.setFontSize(10);
  doc.setTextColor(...SLATE_600);
  doc.text(subtitle, pageWidth / 2, 22, { align: "center" });

  let dividerY = 26;
  if (refText) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(refText, pageWidth / 2, 26.5, { align: "center" });
    dividerY = 29.5;
  }

  // Burgundy divider line
  doc.setDrawColor(...BRAND_RGB);
  doc.setLineWidth(0.7);
  doc.line(margin, dividerY, pageWidth - margin, dividerY);

  // Employee Details Box
  const boxY = dividerY + 4;
  const boxW = pageWidth - margin * 2;
  const boxH = 26;
  doc.setFillColor(...BG_LIGHT);
  doc.setDrawColor(...BORDER_GRAY);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, boxY, boxW, boxH, 2, 2, "FD");

  const col1X = margin + 4;
  const col2X = pageWidth / 2 + 4;
  const drawField = (label: string, value: string, x: number, y: number, maxW: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_900);
    doc.text(`${label}:`, x, y);
    const labelW = doc.getTextWidth(`${label}: `);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...SLATE_600);
    const truncated = doc.splitTextToSize(value, Math.max(20, maxW - labelW))[0] || "";
    doc.text(truncated, x + labelW, y);
  };

  const halfW = boxW / 2 - 8;
  drawField("Employee Name", safeText(employee.name, "N/A"), col1X, boxY + 6.5, halfW);
  drawField("Employee ID", safeText(employee.employeeId, "N/A"), col2X, boxY + 6.5, halfW);
  drawField("Department", safeText(employee.department, "N/A"), col1X, boxY + 13.5, halfW);
  drawField("Designation", safeText(employee.designation, "Staff"), col2X, boxY + 13.5, halfW);
  drawField("Email Address", safeText(employee.email, "N/A"), col1X, boxY + 20.5, halfW);
  drawField(dateLabel, new Date().toLocaleDateString(), col2X, boxY + 20.5, halfW);

  return boxY + boxH + 7;
}

export function generateHandoverSlipPdf(params: {
  companyName: string;
  employee: PdfEmployeeInfo;
  assignedDevices: PdfAssetItem[];
  assignedLicenses: PdfLicenseItem[];
  assignedAccessories?: PdfAccessoryItem[];
  custodianName?: string;
  slipId?: string | null;
  notes?: string;
  signatureDataUrl?: string | null;
}): Blob {
  const {
    companyName,
    employee,
    assignedDevices,
    assignedLicenses,
    assignedAccessories = [],
    custodianName,
    slipId,
    notes,
    signatureDataUrl,
  } = params;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  let cursorY = drawHeaderAndEmployeeBox(
    doc,
    companyName,
    "IT ASSET & SOFTWARE HANDOVER ACKNOWLEDGEMENT SLIP",
    employee,
    "Issue Date",
    slipId ? `Digital Slip Ref: ${slipId}` : undefined
  );

  // Section 1: Hardware List
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...BRAND_RGB);
  doc.text(`Assigned Hardware / Equipment List (${assignedDevices.length} items):`, margin, cursorY);

  const hardwareBody =
    assignedDevices.length > 0
      ? assignedDevices.map((d, i) => [
          String(i + 1),
          [safeText(d.name), d.assetTag ? `Tag: ${d.assetTag}` : "", d.hostName ? `Host: ${d.hostName}` : ""]
            .filter(Boolean)
            .join("\n"),
          safeText(d.serialNumber, "N/A"),
          safeText(d.category, "-"),
          safeText(d.status, "-"),
          safeText(d.location, "Office"),
        ])
      : [["-", "No hardware equipment currently assigned.", "-", "-", "-", "-"]];

  autoTable(doc, {
    startY: cursorY + 2.5,
    margin: { left: margin, right: margin },
    head: [["#", "Device / Asset Name", "Serial Number (S/N)", "Category", "Status", "Location"]],
    body: hardwareBody,
    theme: "grid",
    headStyles: {
      fillColor: BRAND_RGB,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    styles: {
      fontSize: 8,
      cellPadding: 2.5,
      textColor: SLATE_900,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      2: { font: "courier" },
    },
  });

  cursorY = getAfterTableY(doc, cursorY + 18) + 7;

  // Section 2: Software Licenses (if any)
  if (assignedLicenses.length > 0) {
    if (cursorY > pageHeight - 55) {
      doc.addPage();
      cursorY = 18;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...BRAND_RGB);
    doc.text(`Assigned Software License Seats (${assignedLicenses.length} licenses):`, margin, cursorY);

    autoTable(doc, {
      startY: cursorY + 2.5,
      margin: { left: margin, right: margin },
      head: [["#", "Software Application", "License Key / ID", "Expiration Date", "Entitlement"]],
      body: assignedLicenses.map((lic, i) => [
        String(i + 1),
        safeText(lic.name),
        safeText(lic.licenseKey, "Standard Assigned"),
        safeText(lic.expiryDate, "Perpetual / Annual"),
        "Active Licensed Seat",
      ]),
      theme: "grid",
      headStyles: {
        fillColor: BRAND_RGB,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 8.5,
      },
      styles: {
        fontSize: 8,
        cellPadding: 2.5,
        textColor: SLATE_900,
        lineColor: BORDER_GRAY,
        lineWidth: 0.2,
      },
      columnStyles: {
        0: { halign: "center", cellWidth: 10 },
        2: { font: "courier" },
      },
    });

    cursorY = getAfterTableY(doc, cursorY + 18) + 7;
  }

  // Section 3: Issued Accessories & Peripherals (if any)
  if (assignedAccessories.length > 0) {
    if (cursorY > pageHeight - 55) {
      doc.addPage();
      cursorY = 18;
    }

    const totalAccUnits = assignedAccessories.reduce((sum, a) => sum + (Number(a.quantity) || 0), 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...BRAND_RGB);
    doc.text(
      `Issued Accessories & Peripherals (${totalAccUnits} unit${totalAccUnits === 1 ? "" : "s"}):`,
      margin,
      cursorY
    );

    autoTable(doc, {
      startY: cursorY + 2.5,
      margin: { left: margin, right: margin },
      head: [["#", "Accessory / Peripheral Item", "Category", "SKU / Code", "Qty", "Remarks"]],
      body: assignedAccessories.map((acc, i) => [
        String(i + 1),
        safeText(acc.name),
        safeText(acc.category, "End-User Peripherals"),
        safeText(acc.sku, "-"),
        String(acc.quantity),
        safeText(acc.notes, "Issued"),
      ]),
      theme: "grid",
      headStyles: {
        fillColor: BRAND_RGB,
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 8.5,
      },
      styles: {
        fontSize: 8,
        cellPadding: 2.5,
        textColor: SLATE_900,
        lineColor: BORDER_GRAY,
        lineWidth: 0.2,
      },
      columnStyles: {
        0: { halign: "center", cellWidth: 10 },
        3: { font: "courier" },
        4: { halign: "center", cellWidth: 14, fontStyle: "bold" },
      },
    });

    cursorY = getAfterTableY(doc, cursorY + 18) + 7;
  }

  // Declaration & Optional Notes
  if (cursorY > pageHeight - 62) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFillColor(...BG_LIGHT);
  doc.setDrawColor(...BORDER_GRAY);
  doc.setLineWidth(0.25);

  const declText =
    "Declaration: I acknowledge receipt of the company property and software credentials listed above in good working condition. I agree to use this equipment solely for company duties and return it immediately upon separation or transfer.";
  const declLines = doc.splitTextToSize(declText, pageWidth - margin * 2 - 8);
  const noteLines = notes ? doc.splitTextToSize(`Notes: ${notes}`, pageWidth - margin * 2 - 8) : [];
  const boxHeight = 6 + declLines.length * 4 + (noteLines.length > 0 ? 3 + noteLines.length * 4 : 0);

  doc.roundedRect(margin, cursorY, pageWidth - margin * 2, boxHeight, 1.5, 1.5, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_600);
  doc.text(declLines, margin + 4, cursorY + 5);

  if (noteLines.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...SLATE_900);
    doc.text(noteLines, margin + 4, cursorY + 5 + declLines.length * 4 + 2.5);
  }

  cursorY += boxHeight + 10;

  // Signature Section
  if (cursorY > pageHeight - 40) {
    doc.addPage();
    cursorY = 24;
  }

  const sigLeftX = margin;
  const sigRightX = pageWidth - margin - 65;
  const sigWidth = 65;
  const lineY = cursorY + 18;

  if (signatureDataUrl) {
    try {
      doc.addImage(signatureDataUrl, "PNG", sigLeftX + 7, cursorY, 50, 16);
    } catch {
      // Fallback safely if signature image format fails
    }
  }

  doc.setDrawColor(...SLATE_900);
  doc.setLineWidth(0.35);
  doc.line(sigLeftX, lineY, sigLeftX + sigWidth, lineY);
  doc.line(sigRightX, lineY, sigRightX + sigWidth, lineY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(...SLATE_900);
  doc.text(safeText(employee.name, "Employee"), sigLeftX + sigWidth / 2, lineY + 4.5, { align: "center" });
  doc.text(safeText(custodianName, "IT Engineer"), sigRightX + sigWidth / 2, lineY + 4.5, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_600);
  doc.text("Employee Signature & Date", sigLeftX + sigWidth / 2, lineY + 8.5, { align: "center" });
  doc.text("IT Department Custodian", sigRightX + sigWidth / 2, lineY + 8.5, { align: "center" });

  if (signatureDataUrl) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(5, 150, 105);
    doc.text(`Digitally Signed (${new Date().toLocaleString()})`, sigLeftX + sigWidth / 2, lineY + 12.5, {
      align: "center",
    });
  }

  return doc.output("blob");
}

export function generateClearanceCertificatePdf(params: {
  companyName: string;
  employee: PdfEmployeeInfo;
  assignedDevices: PdfAssetItem[];
  assignedLicenses: PdfLicenseItem[];
  assignedAccessories?: PdfAccessoryItem[];
  emailProfile?: PdfEmailSecurityProfile | null;
  custodianName?: string;
}): Blob {
  const {
    companyName,
    employee,
    assignedDevices,
    assignedLicenses,
    assignedAccessories = [],
    emailProfile,
    custodianName,
  } = params;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  let cursorY = drawHeaderAndEmployeeBox(
    doc,
    companyName,
    "EMPLOYEE OFFBOARDING & IT CLEARANCE CERTIFICATE",
    employee,
    "Clearance Date"
  );

  // Section 1: Hardware
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND_RGB);
  doc.text(`1. ASSIGNED HARDWARE & PHYSICAL EQUIPMENT (${assignedDevices.length} ITEMS)`, margin, cursorY);

  const hardwareBody =
    assignedDevices.length > 0
      ? assignedDevices.map((d, i) => [
          String(i + 1),
          [safeText(d.name), d.assetTag ? `Tag: ${d.assetTag}` : "", d.hostName ? `Host: ${d.hostName}` : ""]
            .filter(Boolean)
            .join("\n"),
          safeText(d.serialNumber, "N/A"),
          safeText(d.category, "-"),
          "[ ] Returned   [ ] Damaged/Missing",
        ])
      : [["-", "No company hardware currently assigned — Verified Clear.", "-", "-", "Cleared"]];

  autoTable(doc, {
    startY: cursorY + 2,
    margin: { left: margin, right: margin },
    head: [["#", "Equipment / Tag", "Serial Number (S/N)", "Category", "Physical Return Check"]],
    body: hardwareBody,
    theme: "grid",
    headStyles: {
      fillColor: SLATE_900,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.2,
      textColor: SLATE_900,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 9 },
      2: { font: "courier" },
      4: { halign: "center", cellWidth: 48 },
    },
  });

  cursorY = getAfterTableY(doc, cursorY + 16) + 6;

  // Section 2: Issued Accessories & Peripherals
  if (cursorY > pageHeight - 55) {
    doc.addPage();
    cursorY = 18;
  }

  const totalAccUnits = assignedAccessories.reduce((sum, a) => sum + (Number(a.quantity) || 0), 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND_RGB);
  doc.text(`2. ISSUED ACCESSORIES & PERIPHERALS (${totalAccUnits} UNITS)`, margin, cursorY);

  const accessoryBody =
    assignedAccessories.length > 0
      ? assignedAccessories.map((acc, i) => [
          String(i + 1),
          safeText(acc.name),
          safeText(acc.category, "Peripherals"),
          String(acc.quantity),
          "[ ] Returned   [ ] Damaged/Missing",
        ])
      : [["-", "No accessories / bags / peripherals currently issued — Verified Clear.", "-", "0", "Cleared"]];

  autoTable(doc, {
    startY: cursorY + 2,
    margin: { left: margin, right: margin },
    head: [["#", "Accessory Item (Bag, Mouse, etc.)", "Category", "Qty", "Physical Return Check"]],
    body: accessoryBody,
    theme: "grid",
    headStyles: {
      fillColor: SLATE_900,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.2,
      textColor: SLATE_900,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 9 },
      3: { halign: "center", cellWidth: 14, fontStyle: "bold" },
      4: { halign: "center", cellWidth: 48 },
    },
  });

  cursorY = getAfterTableY(doc, cursorY + 16) + 6;

  // Section 3: Software Licenses
  if (cursorY > pageHeight - 55) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND_RGB);
  doc.text(`3. SOFTWARE LICENSES & SAAS ENTITLEMENTS (${assignedLicenses.length} SEATS)`, margin, cursorY);

  const softwareBody =
    assignedLicenses.length > 0
      ? assignedLicenses.map((lic, i) => [
          String(i + 1),
          safeText(lic.name),
          safeText(lic.licenseKey, "Standard Seat"),
          "[ ] Seat Revoked & Reclaimed",
        ])
      : [["-", "No dedicated software licenses assigned — Verified Clear.", "-", "Cleared"]];

  autoTable(doc, {
    startY: cursorY + 2,
    margin: { left: margin, right: margin },
    head: [["#", "Application / License", "License Key / Tenant ID", "De-provisioning Check"]],
    body: softwareBody,
    theme: "grid",
    headStyles: {
      fillColor: SLATE_900,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.2,
      textColor: SLATE_900,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 9 },
      2: { font: "courier" },
      3: { halign: "center", cellWidth: 48 },
    },
  });

  cursorY = getAfterTableY(doc, cursorY + 16) + 6;

  // Section 4: Identity, Mailbox, MFA & VPN Access Revocation
  if (cursorY > pageHeight - 65) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND_RGB);
  doc.text("4. IDENTITY, MAILBOX, MFA & VPN ACCESS REVOCATION", margin, cursorY);

  const securityRows: string[][] = [
    [
      "Corporate Email / M365 Mailbox",
      safeText(emailProfile?.email || employee.email, "Not Provisioned"),
      safeText(emailProfile?.accountStatus, "Verify AD / M365 Portal"),
      "[ ] Disabled / Cleared",
    ],
    [
      "Duo Multi-Factor Authentication (MFA)",
      safeText(emailProfile?.duoMethod, "Duo Mobile"),
      safeText(emailProfile?.duoStatus, "Verify Duo Admin"),
      "[ ] Disabled / Cleared",
    ],
    [
      "Cynet EDR / Endpoint Protection",
      safeText(emailProfile?.cynetPolicy, "Standard Policy"),
      safeText(emailProfile?.cynetStatus ?? emailProfile?.signetStatus, "Verify Agent"),
      "[ ] Disabled / Cleared",
    ],
    [
      "FortiClient SSO VPN Tunnel",
      safeText(emailProfile?.vpnProfile, "Corporate VPN"),
      safeText(emailProfile?.vpnStatus, "Verify Firewall"),
      "[ ] Disabled / Cleared",
    ],
  ];

  if (emailProfile?.hardwareTokenType && emailProfile.hardwareTokenType !== "None") {
    securityRows.push([
      `Hardware Security Token (${emailProfile.hardwareTokenType})`,
      `Serial: ${safeText(emailProfile.hardwareTokenSerial, "Check IT Record")}`,
      "Issued — Must Return",
      "[ ] Returned / Cleared",
    ]);
  }

  autoTable(doc, {
    startY: cursorY + 2,
    margin: { left: margin, right: margin },
    head: [["System / Access Control", "Account / Profile", "Current State", "IT Security Action"]],
    body: securityRows,
    theme: "grid",
    headStyles: {
      fillColor: SLATE_900,
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    styles: {
      fontSize: 7.8,
      cellPadding: 2.2,
      textColor: SLATE_900,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
    },
    columnStyles: {
      1: { font: "courier" },
      3: { halign: "center", cellWidth: 42 },
    },
  });

  cursorY = getAfterTableY(doc, cursorY + 22) + 6;

  // Remarks & 3-Way Signatures
  if (cursorY > pageHeight - 52) {
    doc.addPage();
    cursorY = 18;
  }

  doc.setDrawColor(...BORDER_GRAY);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, cursorY, pageWidth - margin * 2, 16, 1.5, 1.5, "S");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_600);
  doc.text("IT Clearance Remarks / Pending Deductions (if any):", margin + 3, cursorY + 5);

  cursorY += 32;

  const colW = (pageWidth - margin * 2 - 16) / 3;
  const sigPositions = [margin, margin + colW + 8, margin + (colW + 8) * 2];
  const signers = [
    { name: safeText(employee.name, "Employee"), role: "Employee Signature & Date" },
    { name: safeText(custodianName, "IT Administrator"), role: "IT Department Clearance" },
    { name: "Human Resources (HR)", role: "HR Sign-Off & Seal" },
  ];

  doc.setDrawColor(...SLATE_900);
  doc.setLineWidth(0.35);

  signers.forEach((s, idx) => {
    const x = sigPositions[idx];
    doc.line(x, cursorY, x + colW, cursorY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...SLATE_900);
    doc.text(s.name, x + colW / 2, cursorY + 4.5, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_600);
    doc.text(s.role, x + colW / 2, cursorY + 8.5, { align: "center" });
  });

  return doc.output("blob");
}
