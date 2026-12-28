import mongoose from "mongoose";
import TransportationRequest from "../models/TransportationRequest.js";

function toJson(doc) {
  if (!doc) return null;
  return typeof doc.toJSON === "function" ? doc.toJSON() : doc;
}

function validId(id) {
  return mongoose.isValidObjectId(id);
}

export async function create(data) {
  const doc = await TransportationRequest.create(data);
  return toJson(doc);
}

export async function findById(id) {
  if (!validId(id)) return null;
  return toJson(await TransportationRequest.findById(id).exec());
}

export async function findOne(filter) {
  return toJson(await TransportationRequest.findOne(filter).exec());
}

export async function find(filter = {}, { sort = { created_date: -1 }, limit, skip } = {}) {
  let query = TransportationRequest.find(filter).sort(sort);
  if (skip) query = query.skip(skip);
  if (limit) query = query.limit(limit);
  const docs = await query.exec();
  return docs.map(toJson);
}

export async function count(filter = {}) {
  return TransportationRequest.countDocuments(filter);
}

export async function updateById(id, data) {
  if (!validId(id)) return null;
  const doc = await TransportationRequest.findByIdAndUpdate(id, data, {
    runValidators: true,
    returnDocument: "after",
  });
  return toJson(doc);
}

/** Update only when the request still has the expected status. */
export async function updateIfStatus(id, status, data) {
  if (!validId(id)) return null;
  const doc = await TransportationRequest.findOneAndUpdate({ _id: id, status }, data, {
    runValidators: true,
    returnDocument: "after",
  });
  return toJson(doc);
}
