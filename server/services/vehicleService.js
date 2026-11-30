import { buildSort } from "../lib/query.js";
import * as vehicleRepository from "../repositories/vehicleRepository.js";

const OPTIONAL_FIELDS = ["license_plate", "insurance", "notes"];

export class VehicleError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "VehicleError";
    this.status = status;
  }
}

function parseBoolean(value) {
  if (value === true || value === "true" || value === 1 || value === "1") {
    return true;
  }
  if (value === false || value === "false" || value === 0 || value === "0") {
    return false;
  }
  return Boolean(value);
}

function parseAmount(value) {
  if (value == null || value === "") return null;
  const amount = Number(value);
  if (!Number.isInteger(amount) || amount < 1) {
    throw new VehicleError("amount must be a whole number of at least 1");
  }
  return amount;
}

function normalizeInput(body = {}, { partial = false } = {}) {
  const data = {};

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (!name) {
      throw new VehicleError("name is required");
    }
    data.name = name;
  } else if (!partial) {
    throw new VehicleError("name is required");
  }

  for (const key of OPTIONAL_FIELDS) {
    if (body[key] !== undefined) data[key] = body[key];
  }

  if (body.is_transportation !== undefined) {
    data.is_transportation = parseBoolean(body.is_transportation);
  } else if (!partial) {
    data.is_transportation = false;
  }

  if (data.is_transportation === true) {
    if (body.amount !== undefined) data.amount = parseAmount(body.amount);
    else if (!partial) data.amount = 1;
  } else if (body.amount !== undefined && partial && body.is_transportation === undefined) {
    data.amount = parseAmount(body.amount);
  }

  return data;
}

export async function listVehicles(query = {}) {
  const limitRaw = query.limit !== undefined ? Number(query.limit) : 1000;
  const limit =
    Number.isFinite(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, 10000)
      : 1000;

  return vehicleRepository.find(
    {},
    {
      sort: buildSort(query.sort || "name"),
      limit,
    },
  );
}

export async function getVehicle(id) {
  const doc = await vehicleRepository.findById(id);
  if (!doc) {
    throw new VehicleError("Vehicle not found", 404);
  }
  return doc;
}

export async function createVehicle(body) {
  const data = normalizeInput(body);
  return vehicleRepository.create(data);
}

export async function updateVehicle(id, body) {
  const data = normalizeInput(body, { partial: true });
  const doc = await vehicleRepository.updateById(id, data);
  if (!doc) {
    throw new VehicleError("Vehicle not found", 404);
  }
  return doc;
}

export async function deleteVehicle(id) {
  const doc = await vehicleRepository.deleteById(id);
  if (!doc) {
    throw new VehicleError("Vehicle not found", 404);
  }
  return doc;
}
