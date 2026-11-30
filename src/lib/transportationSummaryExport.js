import * as XLSX from "xlsx";
import { markWorkbookRtl } from "./excel.js";
import { normalizeInvitedFrom } from "./invitedFrom.js";

const MAIN_COLUMNS = ["סוג רכב", "התייצבות", "יעד", "שעת יציאה", "שעת חזרה", "תחום", "הערות"];
const OTHER_COLUMNS = [...MAIN_COLUMNS, "הוזמן מ"];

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
    מקור: row.source === "manual" ? "ידני" : "לוגיסטיקה",
  };
}

function pickColumns(row, columns) {
  const mapped = mapSummaryExportRow(row);
  return Object.fromEntries(columns.map((column) => [column, mapped[column] ?? ""]));
}

function sheetFromRows(rows, columns) {
  const data = (rows || []).map((row) => pickColumns(row, columns));
  return XLSX.utils.json_to_sheet(data, { header: columns });
}

export function downloadDayTransportationWorkbook(rows, date) {
  const list = rows || [];
  const usual = list.filter((row) => !normalizeInvitedFrom(row.invited_from));
  const other = list.filter((row) => normalizeInvitedFrom(row.invited_from));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheetFromRows(usual, MAIN_COLUMNS), "סיכום הסעות");
  XLSX.utils.book_append_sheet(wb, sheetFromRows(other, OTHER_COLUMNS), "הסעות מקבלנים אחרים");
  markWorkbookRtl(wb);
  XLSX.writeFile(wb, `סיכום_הסעות_${date}.xlsx`);
}
