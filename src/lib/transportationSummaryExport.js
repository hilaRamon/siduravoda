import * as XLSX from "xlsx";
import { markWorkbookRtl } from "./excel.js";
import { normalizeInvitedFrom } from "./invitedFrom.js";

const MAIN_COLUMNS = ["סוג רכב", "התייצבות", "יעד", "שעת יציאה", "שעת חזרה", "תחום", "הערות"];
const OTHER_COLUMNS = [...MAIN_COLUMNS, "הוזמן מ"];
const SOURCE_LABELS = { manual: "ידני", logistics: "לוגיסטיקה", request: "בקשה" };

export function mapSummaryExportRow(row) {
  return {
    תאריך: row.date || "",
    "סוג רכב": row.vehicle_name || "",
    התייצבות: row.assembly || "",
    יעד: row.destination || "",
    "שעת יציאה": row.departure_time || "",
    "שעת חזרה": row.return_time || "",
    תחום: row.domain || "",
    הערות: row.notes || "",
    "הוזמן מ": row.invited_from || "",
    מקור: SOURCE_LABELS[row.source] || "לוגיסטיקה",
  };
}

function formatExportDate(value) {
  if (!value) return "";
  const [year, month, day] = String(value).split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function pickColumns(row, columns) {
  const mapped = mapSummaryExportRow(row);
  if (columns.includes("תאריך")) mapped["תאריך"] = formatExportDate(mapped["תאריך"]);
  return Object.fromEntries(columns.map((column) => [column, mapped[column] ?? ""]));
}

function sheetFromRows(rows, columns) {
  const data = (rows || []).map((row) => pickColumns(row, columns));
  return XLSX.utils.json_to_sheet(data, { header: columns });
}

export function downloadTransportationSummaryWorkbook(rows, filename, { includeDate = false } = {}) {
  const mainColumns = includeDate ? ["תאריך", ...MAIN_COLUMNS] : MAIN_COLUMNS;
  const otherColumns = includeDate ? ["תאריך", ...OTHER_COLUMNS] : OTHER_COLUMNS;
  const list = rows || [];
  const usual = list.filter((row) => !normalizeInvitedFrom(row.invited_from));
  const other = list.filter((row) => normalizeInvitedFrom(row.invited_from));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetFromRows(usual, mainColumns), "סיכום הסעות");
  XLSX.utils.book_append_sheet(wb, sheetFromRows(other, otherColumns), "הסעות מקבלנים אחרים");
  markWorkbookRtl(wb);
  XLSX.writeFile(wb, filename);
}

export function downloadDayTransportationWorkbook(rows, date) {
  downloadTransportationSummaryWorkbook(rows, `סיכום_הסעות_${date}.xlsx`);
}
