import { defaultExitTime, defaultReturnTime } from "./scheduleTimes.js";

export const DEFAULT_ASSEMBLY = "טצ";
export const DEFAULT_DOMAIN = "עבודה";
export const DOMAIN_VALUES = [DEFAULT_DOMAIN, 'סופ"ש', "חברתי", "מחזורי"];
// Usual inviter. Empty until the name is set. Keep in sync with src/lib/invitedFrom.js.
export const DEFAULT_INVITED_FROM = "";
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

export function normalizeInvitedFrom(value, defaultName = DEFAULT_INVITED_FROM) {
  const name = value == null ? "" : String(value).trim();
  const usual = defaultName == null ? "" : String(defaultName).trim();
  if (!name || name === usual) return "";
  return name;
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

export const MINIBUS_PATTERN = /מיניבוס|minibus/i;
export const MIDIBUS_PATTERN = /מידיבוס|midibus|medibus/i;
const VEHICLE_TYPE_PATTERNS = { minibus: MINIBUS_PATTERN, midibus: MIDIBUS_PATTERN };
export const VEHICLE_TYPES = Object.keys(VEHICLE_TYPE_PATTERNS);

export function findVehicleByType(vehicles, type) {
  const pattern = VEHICLE_TYPE_PATTERNS[type];
  if (!pattern) return null;
  const matches = (vehicles || []).filter(
    (vehicle) => isTransportationVehicle(vehicle) && pattern.test(vehicle.name || ""),
  );
  matches.sort((a, b) => (a.name || "").localeCompare(b.name || "", "he"));
  return matches[0] || null;
}

export function logisticsDepartureTime(exitTime, date) {
  const value = typeof exitTime === "string" ? exitTime.trim() : "";
  return value || defaultExitTime(date);
}

function patchLogisticsRow(row, { vehicleId, departureTime, destination, link }) {
  const patch = {};
  if (row.vehicle_id !== vehicleId) patch.vehicle_id = vehicleId;
  if (storedDeparture(row.departure_time) !== departureTime) {
    patch.departure_time = departureTime;
  }
  if ((row.destination || "") !== destination) patch.destination = destination;
  if (link) {
    patch.logistics_id = link.logisticsId;
    patch.slot = link.slot;
  }
  if (Object.keys(patch).length === 0) {
    return { action: "skip", reason: "exists" };
  }
  return { action: "update", id: row.id, values: patch };
}

export function planLogisticsInsert({
  date,
  vehicleId,
  exitTime,
  workplaceName,
  logisticsId,
  slot,
  existingRows = [],
}) {
  const departureTime = logisticsDepartureTime(exitTime, date);
  const destination = workplaceName || "";
  const linked = existingRows.find(
    (row) => row.logistics_id === logisticsId && row.slot === slot,
  );
  if (linked) {
    return patchLogisticsRow(linked, { vehicleId, departureTime, destination });
  }
  const unlinked = existingRows.filter(
    (row) =>
      row.source === "logistics" &&
      !row.logistics_id &&
      row.date === date &&
      row.vehicle_id === vehicleId,
  );
  const adopt =
    unlinked.find((row) => (row.destination || "") === destination) ||
    (unlinked.length === 1 ? unlinked[0] : null);
  if (adopt) {
    return patchLogisticsRow(adopt, {
      vehicleId,
      departureTime,
      destination,
      link: { logisticsId, slot },
    });
  }
  return {
    action: "insert",
    values: {
      date,
      vehicle_id: vehicleId,
      source: "logistics",
      logistics_id: logisticsId,
      slot,
      assembly: DEFAULT_ASSEMBLY,
      destination,
      departure_time: departureTime,
      return_time: defaultReturnTime(date),
      domain: DEFAULT_DOMAIN,
      invited_from: "",
    },
  };
}

export function planManualInsert({
  date,
  vehicleId,
  departureTime,
  isTransportation,
  assembly,
  destination,
  returnTime,
  domain = DEFAULT_DOMAIN,
  notes = "",
  invitedFrom,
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
      invited_from: normalizeInvitedFrom(invitedFrom),
    },
  };
}

export function departureChangeAllowed(_existingRows, { departureTime }) {
  const time = normalizeRideTime(departureTime);
  if (time != null && !isClockTime(time)) return false;
  return true;
}

export function isSummaryRowVisible({
  source,
  isTransportation,
  assigned,
  logisticsId,
  vehicleId,
  slotVehicleId,
}) {
  if (!isTransportation) return false;
  if (source === "manual" || source === "request") return true;
  if (logisticsId) return Boolean(slotVehicleId) && slotVehicleId === vehicleId;
  return Boolean(assigned);
}

const VEHICLE_SLOTS = ["vehicle_id", "vehicle_id_2", "vehicle_id_3"];

function assignedVehicleIds(logisticsRows) {
  const ids = new Set();
  for (const row of logisticsRows) {
    for (const key of VEHICLE_SLOTS) {
      if (row[key]) ids.add(row[key]);
    }
  }
  return ids;
}

export function selectVisibleSummaries(rows, logisticsRows) {
  const logisticsByDate = new Map();
  for (const row of logisticsRows) {
    const dayRows = logisticsByDate.get(row.date);
    if (dayRows) dayRows.push(row);
    else logisticsByDate.set(row.date, [row]);
  }
  return rows.filter((row) => {
    const dayRows = logisticsByDate.get(row.date) || [];
    const assigned = assignedVehicleIds(dayRows);
    const logisticsById = Object.fromEntries(dayRows.map((item) => [item.id, item]));
    return isSummaryRowVisible({
      source: row.source,
      isTransportation: row.is_transportation,
      assigned: assigned.has(row.vehicle_id),
      logisticsId: row.logistics_id,
      vehicleId: row.vehicle_id,
      slotVehicleId: row.logistics_id ? logisticsById[row.logistics_id]?.[row.slot] : null,
    });
  });
}
