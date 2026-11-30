import { defaultExitTime, defaultReturnTime } from "./scheduleTimes.js";

export const DEFAULT_ASSEMBLY = "טצ";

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
  if (rows.some((row) => row.departure_time === departureTime)) {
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
    },
  };
}

function planLogisticsUpdate(rows, logisticsRow, departureTime, destination) {
  const patch = {};
  const hourTaken = rows.some(
    (row) => row !== logisticsRow && row.departure_time === departureTime,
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
}) {
  if (!isTransportation) {
    return { action: "reject", reason: "not-transportation" };
  }
  const time = typeof departureTime === "string" ? departureTime.trim() : "";
  if (!time) {
    return { action: "reject", reason: "departure-required" };
  }
  const rows = rowsForVehicle(existingRows, date, vehicleId);
  if (rows.some((row) => row.departure_time === time)) {
    return { action: "reject", reason: "hour-taken" };
  }
  const returnValue =
    typeof returnTime === "string" && returnTime.trim()
      ? returnTime.trim()
      : defaultReturnTime(date);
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
    },
  };
}

export function departureChangeAllowed(
  existingRows,
  { id, date, vehicleId, departureTime },
) {
  const time = typeof departureTime === "string" ? departureTime.trim() : "";
  if (!time) return false;
  return !existingRows.some(
    (row) =>
      row.id !== id &&
      row.date === date &&
      row.vehicle_id === vehicleId &&
      row.departure_time === time,
  );
}

export function isSummaryRowVisible({ source, isTransportation, assigned }) {
  if (!isTransportation) return false;
  if (source === "manual") return true;
  return Boolean(assigned);
}
