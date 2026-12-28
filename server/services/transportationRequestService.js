import crypto from "node:crypto";
import mongoose from "mongoose";
import TransportationRequest from "../models/TransportationRequest.js";
import TransportationSummary from "../models/TransportationSummary.js";
import { DELETION_CHANGED, validateLinkedDeletion } from "../lib/transportationDeletion.js";
import * as transportationRequestRepository from "../repositories/transportationRequestRepository.js";
import * as transportationSummaryRepository from "../repositories/transportationSummaryRepository.js";
import * as vehicleRepository from "../repositories/vehicleRepository.js";
import { normalizeExternalRequest, planExternalUpsert, REQUEST_STATUSES } from "../lib/transportationRequest.js";
import { findVehicleByType } from "../lib/transportationSummary.js";
import {
  TransportationSummaryError,
  deleteTransportationSummary,
  prepareManualTransportation,
} from "./transportationSummaryService.js";

const PAGE_SIZE = 50;
const EXPORT_LIMIT = 20000;

const MESSAGES = {
  "not-found": "הבקשה לא נמצאה",
  "not-pending": "הבקשה כבר טופלה",
  "no-lines": "יש להוסיף לפחות הסעה אחת",
  "vehicle-not-found": "הרכב לא נמצא",
};

export class TransportationRequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "TransportationRequestError";
    this.status = status;
  }
}

function isDuplicateKey(error) {
  return error?.code === 11000;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function transportationVehicles() {
  return vehicleRepository.find({ is_transportation: true }, { limit: 200 });
}

/**
 * Save a request sent by the ordering site.
 * A new external_id creates a pending request. A repeat updates it while it
 * is still pending, and leaves a done or cancelled request unchanged.
 */
export async function upsertExternalRequest(body) {
  const { values, error } = normalizeExternalRequest(body);
  if (error) throw new TransportationRequestError(error);

  const existing = await transportationRequestRepository.findOne({
    external_id: values.external_id,
  });
  const action = planExternalUpsert(existing);
  if (action === "skip") return { request: existing, created: false };
  if (action === "update") {
    const request = await transportationRequestRepository.updateIfStatus(
      existing.id,
      "pending",
      values,
    );
    if (request) return { request, created: false };
    const current = await transportationRequestRepository.findById(existing.id);
    if (!current) throw new TransportationRequestError(MESSAGES["not-found"], 404);
    return { request: current, created: false };
  }
  try {
    const request = await transportationRequestRepository.create(values);
    return { request, created: true };
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const current = await transportationRequestRepository.findOne({
      external_id: values.external_id,
    });
    return { request: current, created: false };
  }
}

export async function listPendingRequests() {
  const [requests, vehicles] = await Promise.all([
    transportationRequestRepository.find(
      { status: "pending" },
      { sort: { "outbound.date": 1, "outbound.time": 1, created_date: 1 }, limit: 500 },
    ),
    transportationVehicles(),
  ]);
  return requests.map((request) => ({
    ...request,
    suggested_vehicle_id: findVehicleByType(vehicles, request.vehicle_type)?.id || null,
  }));
}

export async function listRequests(query = {}) {
  const filter = {};
  if (query.status) {
    if (!REQUEST_STATUSES.includes(query.status)) {
      throw new TransportationRequestError("invalid status");
    }
    filter.status = query.status;
  }
  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search) {
    const pattern = new RegExp(escapeRegex(search), "i");
    filter.$or = [
      "requester_name",
      "requester_phone",
      "purpose",
      "contact_name",
      "outbound.destination",
      "inbound.destination",
    ].map((field) => ({ [field]: pattern }));
  }
  const all = query.all === "true";
  const pageSize = all ? EXPORT_LIMIT : PAGE_SIZE;
  const page = all ? 1 : Math.max(1, Number.parseInt(query.page, 10) || 1);
  const [items, total] = await Promise.all([
    transportationRequestRepository.find(filter, {
      sort: { created_date: -1 },
      skip: (page - 1) * pageSize,
      limit: pageSize,
    }),
    transportationRequestRepository.count(filter),
  ]);
  return { items, total, page, pageSize };
}

export async function getRequest(id) {
  const request = await transportationRequestRepository.findById(id);
  if (!request) throw new TransportationRequestError(MESSAGES["not-found"], 404);
  const transportations = await transportationSummaryRepository.find(
    { request_id: request.id },
    { sort: { date: 1, departure_time: 1 } },
  );
  return { request, transportations };
}

async function prepareLine(line) {
  if (!line?.vehicle_id || !mongoose.isValidObjectId(line.vehicle_id)) {
    throw new TransportationRequestError(MESSAGES["vehicle-not-found"], 404);
  }
  try {
    return await prepareManualTransportation(line);
  } catch (error) {
    if (error instanceof TransportationSummaryError) {
      throw new TransportationRequestError(error.message, error.status);
    }
    throw error;
  }
}

/**
 * Create the rides that were ordered for a pending request and mark it done.
 * All lines are validated before anything is written. If saving a ride fails,
 * the rides saved so far are removed and the request goes back to pending.
 */
export async function completeRequest(id, body = {}) {
  const current = await transportationRequestRepository.findById(id);
  if (!current) throw new TransportationRequestError(MESSAGES["not-found"], 404);
  if (current.status !== "pending") {
    throw new TransportationRequestError(MESSAGES["not-pending"], 409);
  }
  const lines = Array.isArray(body.transportations) ? body.transportations : [];
  if (lines.length === 0) throw new TransportationRequestError(MESSAGES["no-lines"]);

  const prepared = [];
  for (const line of lines) {
    prepared.push(await prepareLine(line));
  }

  const lock = newLock();
  const claimed = await transportationRequestRepository.updateIfStatus(id, "pending", {
    status: "done",
    completed_at: new Date(),
    deletion_lock: lock,
  });
  if (!claimed) throw new TransportationRequestError(MESSAGES["not-pending"], 409);

  const created = [];
  try {
    for (const values of prepared) {
      created.push(
        await transportationSummaryRepository.create({
          ...values,
          source: "request",
          request_id: claimed.id,
        }),
      );
    }
  } catch (error) {
    try {
      await Promise.all(created.map((row) => transportationSummaryRepository.deleteById(row.id)));
      await transportationRequestRepository.updateById(id, { status: "pending", completed_at: null });
    } finally {
      await releaseLock(id, lock.token);
    }
    throw error;
  }
  await releaseLock(id, lock.token);
  delete claimed.deletion_lock;
  return { request: claimed, transportations: created };
}

export async function cancelRequest(id) {
  const current = await transportationRequestRepository.findById(id);
  if (!current) throw new TransportationRequestError(MESSAGES["not-found"], 404);
  const cancelled = await transportationRequestRepository.updateIfStatus(id, "pending", {
    status: "cancelled",
    cancelled_at: new Date(),
  });
  if (!cancelled) throw new TransportationRequestError(MESSAGES["not-pending"], 409);
  return cancelled;
}

export async function reopenRequest(id) {
  const current = await transportationRequestRepository.findById(id);
  if (!current) throw new TransportationRequestError(MESSAGES["not-found"], 404);
  const reopened = await TransportationRequest.findOneAndUpdate(
    { _id: id, status: "cancelled", ...availableLock() },
    { $set: { status: "pending", cancelled_at: null, completed_at: null } },
    { returnDocument: "after", runValidators: true },
  );
  if (!reopened) {
    throw new TransportationRequestError("רק בקשה מבוטלת יכולה לחזור לממתינות", 409);
  }
  return reopened.toJSON();
}

function availableLock() {
  return {
    $or: [
      { deletion_lock: null },
      { "deletion_lock.expires_at": { $lt: new Date() } },
    ],
  };
}

function newLock() {
  return { token: crypto.randomUUID(), expires_at: new Date(Date.now() + 120000) };
}

async function releaseLock(id, token) {
  await TransportationRequest.updateOne(
    { _id: id, "deletion_lock.token": token },
    { $unset: { deletion_lock: 1 } },
    { timestamps: false },
  );
}

function supportsTransactions() {
  const type = mongoose.connection.getClient()?.topology?.description?.type;
  return type === "ReplicaSetWithPrimary" || type === "Sharded";
}

/** Delete a transportation and apply the user's choice to its request. */
export async function deleteLinkedTransportation(summary, action) {
  const requestId = summary.request_id;
  const request = await transportationRequestRepository.findById(requestId);
  if (!request) return deleteTransportationSummary(summary.id);

  const lock = newLock();
  const locked = await TransportationRequest.findOneAndUpdate(
    { _id: requestId, ...availableLock() },
    { $set: { deletion_lock: lock } },
    { returnDocument: "after", timestamps: false },
  ).lean();
  if (!locked) {
    if (!(await transportationRequestRepository.findById(requestId))) {
      return deleteTransportationSummary(summary.id);
    }
    throw new TransportationRequestError(DELETION_CHANGED, 409);
  }

  const load = async (session = null) => {
    const currentRequest = await TransportationRequest.findById(requestId).session(session).lean();
    const linked = await TransportationSummary.find({ request_id: requestId })
      .session(session)
      .lean();
    const selected = linked.find((row) => String(row._id) === String(summary.id));
    if (!selected || !currentRequest) {
      throw new TransportationRequestError(DELETION_CHANGED, 409);
    }
    const invalid = validateLinkedDeletion({
      action,
      status: currentRequest.status,
      count: linked.length,
    });
    if (invalid) throw new TransportationRequestError(invalid.message, invalid.status);
    return {
      currentRequest,
      removed: action === "cancel_all" ? linked : [selected],
    };
  };

  const nextStatus = () => {
    if (action === "reopen") {
      return { status: "pending", completed_at: null, cancelled_at: null };
    }
    if (action === "cancel_all") {
      return { status: "cancelled", cancelled_at: new Date() };
    }
    return null;
  };

  try {
    if (supportsTransactions()) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const { removed } = await load(session);
          const result = await TransportationSummary.deleteMany(
            { _id: { $in: removed.map((row) => row._id) }, request_id: requestId },
            { session },
          );
          if (result.deletedCount !== removed.length) {
            throw new TransportationRequestError(DELETION_CHANGED, 409);
          }
          const patch = nextStatus();
          if (patch) {
            await TransportationRequest.updateOne(
              { _id: requestId },
              { $set: patch },
              { session },
            );
          }
        });
      } finally {
        await session.endSession();
      }
    } else {
      const { currentRequest, removed } = await load();
      try {
        const result = await TransportationSummary.deleteMany({
          _id: { $in: removed.map((row) => row._id) },
          request_id: requestId,
        });
        if (result.deletedCount !== removed.length) {
          throw new TransportationRequestError(DELETION_CHANGED, 409);
        }
        const patch = nextStatus();
        if (patch) {
          await TransportationRequest.updateOne({ _id: requestId }, { $set: patch });
        }
      } catch (error) {
        for (const row of removed) {
          await TransportationSummary.collection.replaceOne(
            { _id: row._id },
            row,
            { upsert: true },
          );
        }
        await TransportationRequest.updateOne(
          { _id: requestId },
          {
            $set: {
              status: currentRequest.status,
              completed_at: currentRequest.completed_at ?? null,
              cancelled_at: currentRequest.cancelled_at ?? null,
            },
          },
        );
        throw error;
      }
    }
    return summary;
  } finally {
    await releaseLock(requestId, lock.token);
  }
}
