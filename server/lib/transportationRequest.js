import { isClockTime, VEHICLE_TYPES } from "./transportationSummary.js";

export const REQUEST_STATUSES = ["pending", "done", "cancelled"];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 1000;
const MAX_EXTERNAL_ID = 200;

function text(value) {
  if (value == null) return "";
  return String(value).trim().slice(0, MAX_TEXT);
}

function normalizeLeg(raw, label, { required }) {
  const leg = raw && typeof raw === "object" ? raw : {};
  const values = {
    date: text(leg.date),
    time: text(leg.time),
    pickup: text(leg.pickup),
    destination: text(leg.destination),
    notes: text(leg.notes),
  };
  const empty = Object.values(values).every((value) => value === "");
  if (empty && !required) return { value: null };
  if (!DATE_RE.test(values.date)) return { error: `${label}.date must be YYYY-MM-DD` };
  if (values.time && !isClockTime(values.time)) return { error: `${label}.time must be HH:MM` };
  return { value: values };
}

/**
 * Validate a request body sent by the ordering site.
 * Returns { values } or { error }.
 */
export function normalizeExternalRequest(body = {}) {
  const externalId = text(body.external_id);
  if (!externalId) return { error: "external_id is required" };
  if (externalId.length > MAX_EXTERNAL_ID) return { error: "external_id is too long" };

  const outbound = normalizeLeg(body.outbound, "outbound", { required: true });
  if (outbound.error) return { error: outbound.error };
  const inbound = normalizeLeg(body.inbound ?? body.return, "inbound", { required: false });
  if (inbound.error) return { error: inbound.error };

  let passengers = null;
  if (body.passengers != null && body.passengers !== "") {
    passengers = Number(body.passengers);
    if (!Number.isInteger(passengers) || passengers < 1) {
      return { error: "passengers must be a positive integer" };
    }
  }

  const vehicleType = text(body.vehicle_type).toLowerCase();
  if (vehicleType && !VEHICLE_TYPES.includes(vehicleType)) {
    return { error: `vehicle_type must be one of: ${VEHICLE_TYPES.join(", ")}` };
  }

  return {
    values: {
      external_id: externalId,
      requester_name: text(body.requester_name),
      requester_phone: text(body.requester_phone),
      purpose: text(body.purpose),
      contact_name: text(body.contact_name),
      contact_phone: text(body.contact_phone),
      trip_type: text(body.trip_type),
      passengers,
      vehicle_type: vehicleType,
      outbound: outbound.value,
      inbound: inbound.value,
    },
  };
}

/** Decide what a repeated send of the same external_id does. */
export function planExternalUpsert(existing) {
  if (!existing) return "create";
  if (existing.status === "pending") return "update";
  return "skip";
}
