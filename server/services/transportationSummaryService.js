import * as transportationSummaryRepository from "../repositories/transportationSummaryRepository.js";
import * as vehicleRepository from "../repositories/vehicleRepository.js";
import * as workplaceLogisticsRepository from "../repositories/workplaceLogisticsRepository.js";
import {
  isClockTime,
  isTransportationVehicle,
  selectVisibleSummaries,
  normalizeDomain,
  normalizeInvitedFrom,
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

function compareSummaryRows(left, right, byDate) {
  if (byDate && left.date !== right.date) {
    return (left.date || "").localeCompare(right.date || "");
  }
  const byTime = compareDepartureTime(left.departure_time, right.departure_time);
  if (byTime !== 0) return byTime;
  return (left.vehicle_name || "").localeCompare(right.vehicle_name || "", "he");
}

function assertRangeDate(value, label) {
  if (!value || !DATE_RE.test(value)) {
    throw new TransportationSummaryError(`${label} must be YYYY-MM-DD`);
  }
}

async function listSummariesForFilter(filter, { limit, byDate }) {
  const [rows, logistics] = await Promise.all([
    transportationSummaryRepository.find(filter, {
      sort: byDate ? { date: 1, departure_time: 1 } : { departure_time: 1 },
      limit,
    }),
    workplaceLogisticsRepository.find(filter, {
      sort: byDate ? { date: 1, created_date: -1 } : { created_date: -1 },
      limit,
    }),
  ]);
  return selectVisibleSummaries(rows, logistics).sort((left, right) =>
    compareSummaryRows(left, right, byDate),
  );
}

export async function listTransportationSummaries(query = {}) {
  if (query.date) {
    assertDate(query.date);
    return listSummariesForFilter(
      { date: query.date },
      { limit: 1000, byDate: false },
    );
  }
  if (query.startDate || query.endDate) {
    if (!query.startDate || !query.endDate) {
      throw new TransportationSummaryError("startDate and endDate are required");
    }
    assertRangeDate(query.startDate, "startDate");
    assertRangeDate(query.endDate, "endDate");
    if (query.startDate > query.endDate) {
      throw new TransportationSummaryError(
        "startDate must be before or equal to endDate",
      );
    }
    return listSummariesForFilter(
      { date: { $gte: query.startDate, $lte: query.endDate } },
      { limit: 20000, byDate: true },
    );
  }
  return transportationSummaryRepository.find(
    {},
    { sort: { date: 1, departure_time: 1 }, limit: 20000 },
  );
}

async function applyLogisticsPlan(plan, result) {
  if (plan.action === "update") {
    await transportationSummaryRepository.updateById(plan.id, plan.values);
    result.updated += 1;
    return;
  }
  if (plan.action !== "insert") {
    result.skipped += 1;
    return;
  }
  try {
    await transportationSummaryRepository.create(plan.values);
    result.inserted += 1;
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    const existing = await transportationSummaryRepository.find(
      { logistics_id: plan.values.logistics_id, slot: plan.values.slot },
      { limit: 1 },
    );
    if (!existing[0]) {
      result.skipped += 1;
      return;
    }
    await transportationSummaryRepository.updateById(existing[0].id, {
      vehicle_id: plan.values.vehicle_id,
      destination: plan.values.destination,
      departure_time: plan.values.departure_time,
    });
    result.updated += 1;
  }
}

export async function ensureLogisticsSummaries(logistics) {
  const result = { inserted: 0, updated: 0, skipped: 0 };
  if (!logistics?.date || !logistics.id) return result;
  const slots = VEHICLE_SLOTS.map((slot) => ({
    slot,
    vehicleId: logistics[slot],
  })).filter((item) => item.vehicleId);
  if (slots.length === 0) return result;

  const vehicleIds = [...new Set(slots.map((item) => item.vehicleId))];
  const vehicles = await vehicleRepository.find(
    { _id: { $in: vehicleIds } },
    { limit: 10 },
  );
  const vehicleById = Object.fromEntries(vehicles.map((vehicle) => [vehicle.id, vehicle]));
  const workplaceName = logistics.workplace?.name || "";

  for (const { slot, vehicleId } of slots) {
    const vehicle = vehicleById[vehicleId];
    if (!isTransportationVehicle(vehicle)) {
      result.skipped += 1;
      continue;
    }
    const existingRows = await transportationSummaryRepository.find(
      {
        date: logistics.date,
        $or: [
          { logistics_id: logistics.id, slot },
          { vehicle_id: vehicleId, source: "logistics", logistics_id: null },
        ],
      },
      { limit: 1000 },
    );
    const plan = planLogisticsInsert({
      date: logistics.date,
      vehicleId,
      exitTime: logistics.exit_time,
      workplaceName,
      logisticsId: logistics.id,
      slot,
      existingRows,
    });
    await applyLogisticsPlan(plan, result);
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

/** Validate a manual ride and return the values to insert, without saving. */
export async function prepareManualTransportation(body = {}) {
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
  const plan = planManualInsert({
    date: body.date,
    vehicleId: vehicle.id,
    departureTime,
    isTransportation: isTransportationVehicle(vehicle),
    assembly: body.assembly,
    destination: body.destination,
    returnTime,
    domain: assertDomain(body.domain),
    notes: normalizeNotes(body.notes),
    invitedFrom: body.invited_from,
  });
  if (plan.action === "reject") {
    throw new TransportationSummaryError(MESSAGES[plan.reason] || plan.reason);
  }
  return plan.values;
}

export async function createManualTransportationSummary(body = {}) {
  const values = await prepareManualTransportation(body);
  return transportationSummaryRepository.create(values);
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
  if (body.invited_from !== undefined) {
    patch.invited_from = normalizeInvitedFrom(body.invited_from);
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
  if (Object.keys(patch).length === 0) return current;
  return transportationSummaryRepository.updateById(id, patch);
}

export async function deleteTransportationSummary(id) {
  const current = await transportationSummaryRepository.deleteById(id);
  if (!current) {
    throw new TransportationSummaryError(MESSAGES["not-found"], 404);
  }
  return current;
}
