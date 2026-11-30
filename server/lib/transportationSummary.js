import { defaultExitTime, defaultReturnTime } from "./scheduleTimes.js";

export const DEFAULT_ASSEMBLY = "טצ";
export const DEFAULT_DOMAIN = "עבודה";
export const DOMAIN_VALUES = [DEFAULT_DOMAIN, 'סופ"ש', "חברתי", "מחזורי"];
const TIME_RE = /^\d{2}:\d{2}$/;

export function normalizeDomain(value) {
  if (value == null) return DEFAULT_DOMAIN;
  const domain = String(value).trim();
  if (domain === "" || DOMAIN_VALUES.includes(domain)) return domain;
  return null;
}

export function normalizeNotes(value) {
  if (value == null) return "";
  return String(value).trim();
}

export function normalizeRideTime(value) {
  if (value == null) return null;
  const time = String(value).trim();
  return time || null;
}

export function isClockTime(value) {
  return typeof value === "string" && TIME_RE.test(value);
}

export function rideHasClockTime(departureTime, returnTime) {
  return isClockTime(departureTime) || isClockTime(returnTime);
}

function storedDeparture(value) {
  return value == null || value === "" ? null : value;
}

export function isTransportationVehicle(vehicle) {
  return vehicle?.is_transportation === true;
}

export function logisticsDepartureTime(exitTime, date) {
  const value = typeof exitTime === "string" ? exitTime.trim() : "";
  return value || defaultExitTime(date);
}

function rowsForVehicle(existingRows, date, vehicleId) {
  return existingRows.filter(
    (row) => row.date === date && row.vehicle_id === vehicleId,
  );
}

export function planLogisticsInsert({
  date,
  vehicleId,
  exitTime,
  workplaceName,
  existingRows = [],
}) {
  const rows = rowsForVehicle(existingRows, date, vehicleId);
  const departureTime = logisticsDepartureTime(exitTime, date);
  const destination = workplaceName || "";
  const logisticsRow = rows.find((row) => row.source === "logistics");
  if (logisticsRow) {
    return planLogisticsUpdate(rows, logisticsRow, departureTime, destination);
  }
  if (rows.some((row) => storedDeparture(row.departure_time) === departureTime)) {
    return { action: "skip", reason: "hour-taken" };
  }
  return {
    action: "insert",
    values: {
      date,
      vehicle_id: vehicleId,
      source: "logistics",
      assembly: DEFAULT_ASSEMBLY,
      destination,
      departure_time: departureTime,
      return_time: defaultReturnTime(date),
      domain: DEFAULT_DOMAIN,
    },
  };
}

function planLogisticsUpdate(rows, logisticsRow, departureTime, destination) {
  const patch = {};
  const hourTaken = rows.some(
    (row) => row !== logisticsRow && storedDeparture(row.departure_time) === departureTime,
  );
  if (logisticsRow.departure_time !== departureTime && !hourTaken) {
    patch.departure_time = departureTime;
  }
  if ((logisticsRow.destination || "") !== destination) {
    patch.destination = destination;
  }
  if (Object.keys(patch).length === 0) {
    return {
      action: "skip",
      reason:
        hourTaken && logisticsRow.departure_time !== departureTime
          ? "hour-taken"
          : "exists",
    };
  }
  return { action: "update", id: logisticsRow.id, values: patch };
}

export function planManualInsert({
  date,
  vehicleId,
  departureTime,
  isTransportation,
  existingRows = [],
  assembly,
  destination,
  returnTime,
  domain = DEFAULT_DOMAIN,
  notes = "",
}) {
  if (!isTransportation) {
    return { action: "reject", reason: "not-transportation" };
  }
  const time = normalizeRideTime(departureTime);
  if (time != null && !isClockTime(time)) {
    return { action: "reject", reason: "departure-required" };
  }
  const returnValue =
    returnTime === undefined ? defaultReturnTime(date) : normalizeRideTime(returnTime);
  if (returnValue != null && !isClockTime(returnValue)) {
    return { action: "reject", reason: "departure-required" };
  }
  if (!rideHasClockTime(time, returnValue)) {
    return { action: "reject", reason: "time-required" };
  }
  const rows = rowsForVehicle(existingRows, date, vehicleId);
  if (rows.some((row) => storedDeparture(row.departure_time) === time)) {
    return { action: "reject", reason: "hour-taken" };
  }
  return {
    action: "insert",
    values: {
      date,
      vehicle_id: vehicleId,
      source: "manual",
      assembly: assembly == null ? DEFAULT_ASSEMBLY : String(assembly),
      destination: destination == null ? "" : String(destination),
      departure_time: time,
      return_time: returnValue,
      domain: domain == null ? DEFAULT_DOMAIN : String(domain),
      notes: notes == null ? "" : String(notes),
    },
  };
}

export function departureChangeAllowed(
  existingRows,
  { id, date, vehicleId, departureTime },
) {
  const time = normalizeRideTime(departureTime);
  if (time != null && !isClockTime(time)) return false;
  return !existingRows.some(
    (row) =>
      row.id !== id &&
      row.date === date &&
      row.vehicle_id === vehicleId &&
      storedDeparture(row.departure_time) === time,
  );
}

export function isSummaryRowVisible({ source, isTransportation, assigned }) {
  if (!isTransportation) return false;
  if (source === "manual") return true;
  return Boolean(assigned);
}
