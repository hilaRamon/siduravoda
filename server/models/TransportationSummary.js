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
      enum: ["logistics", "manual"],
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
  { date: 1, vehicle_id: 1, departure_time: 1 },
  { unique: true },
);

const TransportationSummary =
  mongoose.models.TransportationSummary ||
  mongoose.model("TransportationSummary", transportationSummarySchema);

export default TransportationSummary;
