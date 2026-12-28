import mongoose from "mongoose";
import { defaultReturnTime } from "../lib/scheduleTimes.js";
import { DEFAULT_DOMAIN, DOMAIN_VALUES, isClockTime, rideHasClockTime } from "../lib/transportationSummary.js";
import { baseSchemaOptions } from "./schemaOptions.js";

const TIME_REQUIRED = "יש לבחור שעת יציאה או שעת חזרה";

function clockTimeOrNull(value) {
  return value == null || value === "" || isClockTime(value);
}

const transportationSummarySchema = new mongoose.Schema(
  {
    date: { type: String, required: true, trim: true },
    vehicle_id: { type: String, required: true, trim: true, ref: "Vehicle" },
    source: {
      type: String,
      required: true,
      enum: ["logistics", "manual", "request"],
    },
    assembly: { type: String, default: "טצ" },
    destination: { type: String, default: "" },
    departure_time: {
      type: String,
      default: null,
      trim: true,
      validate: clockTimeOrNull,
    },
    return_time: {
      type: String,
      default() {
        return defaultReturnTime(this.date);
      },
      trim: true,
      validate: clockTimeOrNull,
    },
    domain: {
      type: String,
      enum: ["", ...DOMAIN_VALUES],
      default: DEFAULT_DOMAIN,
      trim: true,
    },
    notes: { type: String, default: "", trim: true },
    invited_from: { type: String, default: "", trim: true },
    logistics_id: { type: String, trim: true },
    slot: {
      type: String,
      enum: ["vehicle_id", "vehicle_id_2", "vehicle_id_3"],
    },
    request_id: { type: String, trim: true, ref: "TransportationRequest", index: true },
  },
  baseSchemaOptions,
);

transportationSummarySchema.pre("validate", function requireOneRideTime() {
  if (this.departure_time === "") this.departure_time = null;
  if (this.return_time === "") this.return_time = null;
  if (!rideHasClockTime(this.departure_time, this.return_time)) {
    this.invalidate("departure_time", TIME_REQUIRED);
  }
});

transportationSummarySchema.index(
  { logistics_id: 1, slot: 1 },
  {
    unique: true,
    partialFilterExpression: {
      logistics_id: { $type: "string" },
      slot: { $type: "string" },
    },
  },
);

const TransportationSummary =
  mongoose.models.TransportationSummary ||
  mongoose.model("TransportationSummary", transportationSummarySchema);

export default TransportationSummary;
