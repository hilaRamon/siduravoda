import * as transportationSummaryRepository from "../repositories/transportationSummaryRepository.js";
import * as vehicleRepository from "../repositories/vehicleRepository.js";
import * as workplaceLogisticsRepository from "../repositories/workplaceLogisticsRepository.js";
import {
  departureChangeAllowed,
  isClockTime,
  isSummaryRowVisible,
  isTransportationVehicle,
  normalizeDomain,
  normalizeNotes,
  normalizeRideTime,
  planLogisticsInsert,
  planManualInsert,
  rideHasClockTime,
} from "../lib/transportationSummary.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const VEHICLE_SLOTS = ["vehicle_id", "vehicle_id_2", "vehicle_id_3"];

const MESSAGES = {
  "not-transportation": "הרכב אינו מסומן כרכב הסעה",
  "departure-required": "יש לבחור שעת יציאה",
  "time-required": "יש לבחור שעת יציאה או שעת חזרה",
  "hour-taken": "לרכב זה כבר יש הסעה בשעה הזו",
  "not-found": "ההסעה לא נמצאה",
  "vehicle-not-found": "הרכב לא נמצא",
  "domain-invalid": "תחום לא חוקי",
};

export class TransportationSummaryError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "TransportationSummaryError";
    this.status = status;
  }
}

function assertDate(date) {
  if (!date || !DATE_RE.test(date)) {
    throw new TransportationSummaryError("date must be YYYY-MM-DD");
  }
}

function assertRideTime(value) {
  const time = normalizeRideTime(value);
  if (time != null && !isClockTime(time)) {
    throw new TransportationSummaryError(MESSAGES["departure-required"]);
  }
  return time;
}

function storedTime(value) {
  return value == null || value === "" ? null : value;
}

function assertDomain(value) {
  const domain = normalizeDomain(value);
  if (domain == null) {
    throw new TransportationSummaryError(MESSAGES["domain-invalid"]);
  }
  return domain;
}

function compareDepartureTime(left, right) {
  const a = storedTime(left);
  const b = storedTime(right);
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  return a.localeCompare(b);
}

function isDuplicateKey(error) {
  return error?.code === 11000;
}

function assignedVehicleIds(logisticsRows) {
  const ids = new Set();
  for (const row of logisticsRows) {
    for (const key of VEHICLE_SLOTS) {
      if (row[key]) ids.add(row[key]);
    }
  }
  return ids;
}

export async function listTransportationSummaries(query = {}) {
  if (!query.date) {
    return transportationSummaryRepository.find(
      {},
      { sort: { date: 1, departure_time: 1 }, limit: 20000 },
    );
  }
  assertDate(query.date);
  const [rows, logistics] = await Promise.all([
    transportationSummaryRepository.find(
      { date: query.date },
      { sort: { departure_time: 1 }, limit: 1000 },
    ),
    workplaceLogisticsRepository.find(
      { date: query.date },
      { sort: { created_date: -1 }, limit: 1000 },
    ),
  ]);
  const assigned = assignedVehicleIds(logistics);
  return rows
    .filter((row) =>
      isSummaryRowVisible({
        source: row.source,
        isTransportation: row.is_transportation,
        assigned: assigned.has(row.vehicle_id),
      }),
    )
    .sort((a, b) => {
      const byTime = compareDepartureTime(a.departure_time, b.departure_time);
      if (byTime !== 0) return byTime;
      return (a.vehicle_name || "").localeCompare(b.vehicle_name || "", "he");
    });
}

export async function ensureLogisticsSummaries(logistics) {
  const result = { inserted: 0, updated: 0, skipped: 0 };
  if (!logistics?.date) return result;
  const vehicleIds = VEHICLE_SLOTS.map((key) => logistics[key]).filter(Boolean);
  if (vehicleIds.length === 0) return result;

  const vehicles = await vehicleRepository.find(
    { _id: { $in: vehicleIds } },
    { limit: 10 },
  );
  const vehicleById = Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const workplaceName = logistics.workplace?.name || "";

  for (const vehicleId of vehicleIds) {
    const vehicle = vehicleById[vehicleId];
    if (!isTransportationVehicle(vehicle)) {
      result.skipped += 1;
      continue;
    }
    const existingRows = await transportationSummaryRepository.find(
      { date: logistics.date, vehicle_id: vehicleId },
      { limit: 20 },
    );
    const plan = planLogisticsInsert({
      date: logistics.date,
      vehicleId,
      exitTime: logistics.exit_time,
      workplaceName,
      existingRows,
    });
    if (plan.action === "update") {
      try {
        await transportationSummaryRepository.updateById(plan.id, plan.values);
        result.updated += 1;
      } catch (error) {
        if (isDuplicateKey(error)) {
          result.skipped += 1;
          continue;
        }
        throw error;
      }
      continue;
    }
    if (plan.action !== "insert") {
      result.skipped += 1;
      continue;
    }
    try {
      await transportationSummaryRepository.create(plan.values);
      result.inserted += 1;
    } catch (error) {
      if (isDuplicateKey(error)) {
        result.skipped += 1;
        continue;
      }
      throw error;
    }
  }
  return result;
}

export async function backfillTransportationSummaries() {
  const logisticsRows = await workplaceLogisticsRepository.find(
    {},
    { sort: { date: 1 }, limit: 100000 },
  );
  const totals = { logistics: logisticsRows.length, inserted: 0, updated: 0, skipped: 0 };
  for (const row of logisticsRows) {
    const result = await ensureLogisticsSummaries(row);
    totals.inserted += result.inserted;
    totals.updated += result.updated;
    totals.skipped += result.skipped;
  }
  return totals;
}

export async function createManualTransportationSummary(body = {}) {
  assertDate(body.date);
  if (!body.vehicle_id) {
    throw new TransportationSummaryError(MESSAGES["vehicle-not-found"], 404);
  }
  const departureTime = assertRideTime(body.departure_time);
  const returnTime =
    body.return_time === undefined ? undefined : assertRideTime(body.return_time);
  const vehicle = await vehicleRepository.findById(body.vehicle_id);
  if (!vehicle) {
    throw new TransportationSummaryError(MESSAGES["vehicle-not-found"], 404);
  }
  const existingRows = await transportationSummaryRepository.find(
    { date: body.date, vehicle_id: vehicle.id },
    { limit: 50 },
  );
  const plan = planManualInsert({
    date: body.date,
    vehicleId: vehicle.id,
    departureTime,
    isTransportation: isTransportationVehicle(vehicle),
    existingRows,
    assembly: body.assembly,
    destination: body.destination,
    returnTime,
    domain: assertDomain(body.domain),
    notes: normalizeNotes(body.notes),
  });
  if (plan.action === "reject") {
    throw new TransportationSummaryError(MESSAGES[plan.reason] || plan.reason);
  }
  try {
    return await transportationSummaryRepository.create(plan.values);
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw new TransportationSummaryError(MESSAGES["hour-taken"]);
    }
    throw error;
  }
}

export async function updateTransportationSummary(id, body = {}) {
  const current = await transportationSummaryRepository.findById(id);
  if (!current) {
    throw new TransportationSummaryError(MESSAGES["not-found"], 404);
  }
  const vehicle = await vehicleRepository.findById(current.vehicle_id);
  if (!isTransportationVehicle(vehicle)) {
    throw new TransportationSummaryError(MESSAGES["not-transportation"]);
  }

  const patch = {};
  if (body.assembly !== undefined) {
    patch.assembly = body.assembly == null ? "" : String(body.assembly);
  }
  if (body.destination !== undefined) {
    patch.destination = body.destination == null ? "" : String(body.destination);
  }
  if (body.domain !== undefined) {
    patch.domain = assertDomain(body.domain);
  }
  if (body.notes !== undefined) {
    patch.notes = normalizeNotes(body.notes);
  }
  const touchesDeparture = body.departure_time !== undefined;
  const touchesReturn = body.return_time !== undefined;
  let nextDeparture = storedTime(current.departure_time);
  let nextReturn = storedTime(current.return_time);
  if (touchesDeparture) {
    nextDeparture = assertRideTime(body.departure_time);
    patch.departure_time = nextDeparture;
  }
  if (touchesReturn) {
    nextReturn = assertRideTime(body.return_time);
    patch.return_time = nextReturn;
  }
  if (
    (touchesDeparture || touchesReturn) &&
    !rideHasClockTime(nextDeparture, nextReturn)
  ) {
    throw new TransportationSummaryError(MESSAGES["time-required"]);
  }
  if (touchesDeparture) {
    const existingRows = await transportationSummaryRepository.find(
      { date: current.date, vehicle_id: current.vehicle_id },
      { limit: 50 },
    );
    if (
      !departureChangeAllowed(existingRows, {
        id: current.id,
        date: current.date,
        vehicleId: current.vehicle_id,
        departureTime: nextDeparture,
      })
    ) {
      throw new TransportationSummaryError(MESSAGES["hour-taken"]);
    }
  }

  if (Object.keys(patch).length === 0) return current;
  try {
    return await transportationSummaryRepository.updateById(id, patch);
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw new TransportationSummaryError(MESSAGES["hour-taken"]);
    }
    throw error;
  }
}
