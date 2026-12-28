import { DEFAULT_INVITED_FROM } from "./invitedFrom.js";

export const VEHICLE_TYPE_LABELS = { minibus: "מיניבוס", midibus: "מידיבוס" };
const DOMAIN_VALUES = ["עבודה", 'סופ"ש', "חברתי", "מחזורי"];
const DEFAULT_DOMAIN = "עבודה";

let lineSeq = 0;

function nextLineKey() {
  lineSeq += 1;
  return `line-${lineSeq}`;
}

function joinNotes(outboundNotes, returnNotes) {
  return [outboundNotes, returnNotes ? `חזור: ${returnNotes}` : ""].filter(Boolean).join(" | ");
}

export function emptyRequestLine(date = "", vehicleId = "") {
  return {
    key: nextLineKey(),
    date,
    vehicleId,
    assembly: "טצ",
    destination: "",
    departureTime: null,
    returnTime: null,
    domain: DEFAULT_DOMAIN,
    notes: "",
    invitedFrom: DEFAULT_INVITED_FROM,
  };
}

export function copyRequestLine(line) {
  return { ...line, key: nextLineKey() };
}

/**
 * Starting "what was ordered" lines for a request.
 * One line for the outbound trip, with the return time when the return is on
 * the same day. A return on another day gets its own line.
 */
export function prefillRequestLines(request) {
  const outbound = request?.outbound || {};
  const inbound = request?.inbound || null;
  const vehicleId = request?.suggested_vehicle_id || "";
  const domain = DOMAIN_VALUES.includes(request?.trip_type) ? request.trip_type : DEFAULT_DOMAIN;
  const sameDayReturn = Boolean(inbound) && (!inbound.date || inbound.date === outbound.date);

  const first = {
    ...emptyRequestLine(outbound.date || "", vehicleId),
    assembly: outbound.pickup || "טצ",
    destination: outbound.destination || "",
    departureTime: outbound.time || null,
    returnTime: sameDayReturn ? inbound.time || null : null,
    domain,
    notes: joinNotes(outbound.notes, sameDayReturn ? inbound.notes : ""),
  };
  if (!inbound || sameDayReturn) return [first];

  const second = {
    ...emptyRequestLine(inbound.date, vehicleId),
    assembly: inbound.pickup || "",
    destination: inbound.destination || "",
    returnTime: inbound.time || null,
    domain,
    notes: inbound.notes || "",
  };
  return [first, second];
}

export function requestLineError(line) {
  if (!line.date) return "יש לבחור תאריך";
  if (!line.vehicleId) return "יש לבחור רכב";
  if (!line.departureTime && !line.returnTime) return "יש לבחור שעת יציאה או שעת חזרה";
  return "";
}

export function requestLinePayload(line) {
  return {
    date: line.date,
    vehicle_id: line.vehicleId,
    assembly: line.assembly,
    destination: line.destination,
    departure_time: line.departureTime || null,
    return_time: line.returnTime || null,
    domain: line.domain,
    notes: line.notes,
    invited_from: line.invitedFrom,
  };
}
