export interface ContactExportEntry {
  id: string;
  fullName: string;
  phoneNumbers: Array<{
    number: string;
    label: "Work SIM" | "Mobile" | "Home" | "Other";
  }>;
  email?: string;
  organization?: string;
  department?: string;
  designation?: string;
  employeeCode?: string;
  operator?: string;
  creditLimit?: number;
  currency?: string;
  status?: string;
  notes?: string;
}

/**
 * Escapes special characters per RFC 2426 (vCard 3.0) so commas, semicolons,
 * and newlines never corrupt Android or iPhone contact imports.
 */
function escapeVCardText(value?: string | null): string {
  if (!value) return "";
  return String(value)
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .trim();
}

/**
 * Detects broken Excel CSV scientific notation strings like "8.80184E+12".
 */
export function isScientificPhoneNotation(raw?: string | null): boolean {
  if (!raw) return false;
  return /^\d+(\.\d+)?[eE][+-]?\d+$/.test(String(raw).trim());
}

/**
 * Normalizes Bangladeshi & international mobile numbers while keeping leading '+'.
 * Returns empty string for unrecoverable scientific-notation strings (e.g. 8.80184E+12).
 */
export function normalizePhoneNumber(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = String(raw).trim();
  if (isScientificPhoneNotation(trimmed)) return "";
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/[^\d]/g, "");
  if (!digits) return "";
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Formats raw Excel numeric/text cell values into clean Bangladeshi mobile numbers (+8801XXXXXXXXX).
 * Preserves scientific notation strings verbatim so callers can warn the user instead of corrupting digits.
 */
export function formatImportedPhone(raw: unknown): string {
  if (raw === null || raw === undefined) return "";

  let rawStr: string;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw === 0) return "";
    // Excel `.xlsx` stores unformatted phone numbers as exact IEEE-754 integers (up to 15 digits)
    rawStr = Math.round(raw).toLocaleString("en-US", {
      useGrouping: false,
      maximumFractionDigits: 0,
    });
  } else {
    rawStr = String(raw).trim();
  }

  if (!rawStr) return "";
  if (isScientificPhoneNotation(rawStr)) return rawStr;

  // Strip leading Excel text apostrophe ('017...) and formatting punctuation
  const cleaned = rawStr.replace(/^'+/, "").trim();
  const hasPlus = cleaned.startsWith("+");
  const digits = cleaned.replace(/[^\d]/g, "");
  if (!digits) return "";

  // Standardize Bangladesh mobile numbers (prefixes 013 - 019)
  if (/^1[3-9]\d{8}$/.test(digits)) {
    return `+880${digits}`;
  }
  if (/^01[3-9]\d{8}$/.test(digits)) {
    return `+88${digits}`;
  }
  if (/^8801[3-9]\d{8}$/.test(digits)) {
    return `+${digits}`;
  }

  return hasPlus ? `+${digits}` : digits;
}

/**
 * Produces a comparable local phone key by stripping '+' and Bangladesh country prefix '88'.
 */
export function canonicalPhoneKey(raw?: string | null): string {
  const normalized = normalizePhoneNumber(raw);
  if (!normalized) return "";
  return normalized.replace(/^\+?88(?=01)/, "");
}

/**
 * Auto-detects Bangladesh mobile telecom operator from dialing prefix.
 */
export function detectBdOperator(
  raw?: string | null
): "Grameenphone" | "Robi" | "Banglalink" | "Airtel" | "Teletalk" {
  const key = canonicalPhoneKey(raw);
  if (key.startsWith("018")) return "Robi";
  if (key.startsWith("019") || key.startsWith("014")) return "Banglalink";
  if (key.startsWith("016")) return "Airtel";
  if (key.startsWith("015")) return "Teletalk";
  return "Grameenphone";
}

/**
 * Splits a display name into [First, Last] for vCard `N:Last;First;;;`
 * so Apple iOS Contacts & Google/Samsung Android Contacts sort reliably.
 */
function splitNameForVCard(fullName: string): { first: string; last: string } {
  const clean = fullName.trim().replace(/\s+/g, " ");
  if (!clean) return { first: "Contact", last: "" };
  const parts = clean.split(" ");
  if (parts.length === 1) {
    return { first: parts[0], last: "" };
  }
  const last = parts[parts.length - 1];
  const first = parts.slice(0, -1).join(" ");
  return { first, last };
}

/**
 * Deduplicates phone numbers inside a single contact entry.
 */
function dedupePhones(
  phones: ContactExportEntry["phoneNumbers"]
): Array<{ number: string; label: "Work SIM" | "Mobile" | "Home" | "Other" }> {
  const seen = new Set<string>();
  const out: Array<{ number: string; label: "Work SIM" | "Mobile" | "Home" | "Other" }> = [];
  for (const p of phones) {
    const clean = normalizePhoneNumber(p.number);
    if (!clean) continue;
    const key = clean.replace(/^\+88/, "");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ number: clean, label: p.label });
  }
  return out;
}

/**
 * Generates RFC 2426 vCard 3.0 text compatible with both:
 *  - iPhone / iPad (iOS Contacts via Safari, Files, AirDrop, Mail)
 *  - Android (Google Contacts / Samsung Contacts Import .vcf)
 */
export function buildVCardContent(entries: ContactExportEntry[]): string {
  const cards: string[] = [];
  const revTimestamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

  for (const entry of entries) {
    const validPhones = dedupePhones(entry.phoneNumbers);
    if (validPhones.length === 0) continue;

    const fullName = (entry.fullName || validPhones[0].number || "Corporate Contact").trim();
    const { first, last } = splitNameForVCard(fullName);

    const lines: string[] = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      "PRODID:-//Mainetti Bangladesh IT//Corporate Directory//EN",
      `N:${escapeVCardText(last)};${escapeVCardText(first)};;;`,
      `FN:${escapeVCardText(fullName)}`,
    ];

    if (entry.organization || entry.department) {
      const org = escapeVCardText(entry.organization || "Mainetti");
      const dept = escapeVCardText(entry.department || "");
      lines.push(dept ? `ORG:${org};${dept}` : `ORG:${org}`);
    }

    if (entry.designation) {
      lines.push(`TITLE:${escapeVCardText(entry.designation)}`);
    }

    for (const phone of validPhones) {
      const typeTag =
        phone.label === "Work SIM"
          ? "WORK,CELL,VOICE"
          : phone.label === "Home"
          ? "HOME,VOICE"
          : "CELL,VOICE";
      lines.push(`TEL;TYPE=${typeTag}:${phone.number}`);
    }

    if (entry.email && entry.email.trim()) {
      lines.push(`EMAIL;TYPE=INTERNET,WORK:${escapeVCardText(entry.email)}`);
    }

    const noteParts: string[] = [];
    if (entry.employeeCode) noteParts.push(`Employee ID: ${entry.employeeCode}`);
    if (entry.operator) noteParts.push(`SIM Operator: ${entry.operator}`);
    if (typeof entry.creditLimit === "number" && entry.creditLimit > 0) {
      noteParts.push(`Credit Limit: ${entry.currency || "BDT"} ${entry.creditLimit.toLocaleString()}`);
    }
    if (entry.notes) noteParts.push(entry.notes);

    if (noteParts.length > 0) {
      lines.push(`NOTE:${escapeVCardText(noteParts.join(" | "))}`);
    }

    lines.push(`REV:${revTimestamp}`);
    lines.push("END:VCARD");
    cards.push(lines.join("\r\n"));
  }

  return cards.join("\r\n") + (cards.length > 0 ? "\r\n" : "");
}

/**
 * Triggers a browser download of a UTF-8 `.vcf` file using CRLF line breaks.
 */
export function downloadVCardFile(entries: ContactExportEntry[], filename?: string): number {
  const valid = entries.filter((e) => dedupePhones(e.phoneNumbers).length > 0);
  if (valid.length === 0) return 0;

  const content = buildVCardContent(valid);
  const blob = new Blob([content], { type: "text/vcard;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const safeName =
    filename ||
    `mainetti-contacts-${new Date().toISOString().slice(0, 10)}.vcf`;

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName.endsWith(".vcf") ? safeName : `${safeName}.vcf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return valid.length;
}

/**
 * Exports a Google Contacts CSV format as an optional secondary option
 * for quick desktop import at contacts.google.com.
 */
export function downloadGoogleContactsCsv(entries: ContactExportEntry[], filename?: string): number {
  const valid = entries.filter((e) => dedupePhones(e.phoneNumbers).length > 0);
  if (valid.length === 0) return 0;

  const escCsv = (val?: string | number | null) => {
    const s = val === undefined || val === null ? "" : String(val);
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const headers = [
    "Name",
    "Given Name",
    "Family Name",
    "Organization 1 - Name",
    "Organization 1 - Department",
    "Organization 1 - Title",
    "E-mail 1 - Type",
    "E-mail 1 - Value",
    "Phone 1 - Type",
    "Phone 1 - Value",
    "Phone 2 - Type",
    "Phone 2 - Value",
    "Notes",
  ];

  const rows = [headers.map(escCsv).join(",")];
  for (const entry of valid) {
    const phones = dedupePhones(entry.phoneNumbers);
    const { first, last } = splitNameForVCard(entry.fullName || phones[0].number);
    const noteParts: string[] = [];
    if (entry.employeeCode) noteParts.push(`ID: ${entry.employeeCode}`);
    if (entry.operator) noteParts.push(`Operator: ${entry.operator}`);
    if (typeof entry.creditLimit === "number" && entry.creditLimit > 0) {
      noteParts.push(`Limit: ${entry.currency || "BDT"} ${entry.creditLimit}`);
    }
    if (entry.notes) noteParts.push(entry.notes);

    rows.push(
      [
        entry.fullName,
        first,
        last,
        entry.organization || "",
        entry.department || "",
        entry.designation || "",
        entry.email ? "Work" : "",
        entry.email || "",
        phones[0] ? phones[0].label : "",
        phones[0] ? phones[0].number : "",
        phones[1] ? phones[1].label : "",
        phones[1] ? phones[1].number : "",
        noteParts.join(" | "),
      ]
        .map(escCsv)
        .join(",")
    );
  }

  const csvString = "\uFEFF" + rows.join("\r\n");
  const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const safeName =
    filename ||
    `mainetti-google-contacts-${new Date().toISOString().slice(0, 10)}.csv`;

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName.endsWith(".csv") ? safeName : `${safeName}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return valid.length;
}
