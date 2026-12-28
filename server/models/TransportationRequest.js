import mongoose from "mongoose";
import { REQUEST_STATUSES } from "../lib/transportationRequest.js";
import { VEHICLE_TYPES } from "../lib/transportationSummary.js";
import { baseSchemaOptions } from "./schemaOptions.js";

const legSchema = new mongoose.Schema(
  {
    date: { type: String, default: "", trim: true },
    time: { type: String, default: "", trim: true },
    pickup: { type: String, default: "", trim: true },
    destination: { type: String, default: "", trim: true },
    notes: { type: String, default: "", trim: true },
  },
  { _id: false },
);

const transportationRequestSchema = new mongoose.Schema(
  {
    external_id: { type: String, required: true, trim: true, unique: true },
    status: { type: String, enum: REQUEST_STATUSES, default: "pending" },
    requester_name: { type: String, default: "", trim: true },
    requester_phone: { type: String, default: "", trim: true },
    purpose: { type: String, default: "", trim: true },
    contact_name: { type: String, default: "", trim: true },
    contact_phone: { type: String, default: "", trim: true },
    trip_type: { type: String, default: "", trim: true },
    passengers: { type: Number, default: null, min: 1 },
    vehicle_type: { type: String, enum: ["", ...VEHICLE_TYPES], default: "" },
    outbound: { type: legSchema, required: true },
    inbound: { type: legSchema, default: null },
    completed_at: { type: Date, default: null },
    cancelled_at: { type: Date, default: null },
    deletion_lock: {
      type: new mongoose.Schema(
        { token: String, expires_at: Date },
        { _id: false },
      ),
      default: undefined,
    },
  },
  baseSchemaOptions,
);

transportationRequestSchema.index({ status: 1, "outbound.date": 1 });

const TransportationRequest =
  mongoose.models.TransportationRequest ||
  mongoose.model("TransportationRequest", transportationRequestSchema);

export default TransportationRequest;
