/**
 * Keep one minibus and one medibus. Point logistics slots and summary rows
 * from the other matching vehicles at the one that stays, delete the extras,
 * then fill a summary row for every logistics picker and set every
 * summary domain to עבודה.
 * Does not run on server startup.
 *
 *   npm run merge:transportation-vehicles
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import { migrateTransportationSummaryIndex } from "../lib/migrateTransportationSummaryIndex.js";
import TransportationSummary from "../models/TransportationSummary.js";
import Vehicle from "../models/Vehicle.js";
import WorkplaceLogistics from "../models/WorkplaceLogistics.js";
import { DEFAULT_DOMAIN } from "../lib/transportationSummary.js";
import { backfillTransportationSummaries } from "../services/transportationSummaryService.js";

dotenv.config();

const MINIBUS = /מיניבוס|minibus/i;
const MEDIBUS = /מידיבוס|midibus|medibus/i;
const SLOTS = ["vehicle_id", "vehicle_id_2", "vehicle_id_3"];

function idOf(vehicle) {
  return String(vehicle._id);
}

function byName(vehicles) {
  return [...vehicles].sort((a, b) => (a.name || "").localeCompare(b.name || "", "he"));
}

async function mergeGroup(vehicles, label) {
  if (vehicles.length === 0) {
    console.log(`No ${label} vehicles.`);
    return { slots: 0, summaries: 0 };
  }
  const ordered = byName(vehicles);
  const keep = ordered[0];
  const extras = ordered.slice(1);
  keep.is_transportation = true;
  keep.amount = ordered.length;
  await keep.save();

  let slots = 0;
  let summaries = 0;
  const extraIds = extras.map(idOf);
  if (extraIds.length > 0) {
    for (const slot of SLOTS) {
      const result = await WorkplaceLogistics.updateMany(
        { [slot]: { $in: extraIds } },
        { $set: { [slot]: idOf(keep) } },
      );
      slots += result.modifiedCount || 0;
    }
    const summaryResult = await TransportationSummary.updateMany(
      { vehicle_id: { $in: extraIds } },
      { $set: { vehicle_id: idOf(keep) } },
    );
    summaries += summaryResult.modifiedCount || 0;
    await Vehicle.deleteMany({ _id: { $in: extraIds } });
  }

  console.log(
    `Kept ${label}: ${keep.name}. Amount: ${keep.amount}. Deleted: ${
      extras.map((vehicle) => vehicle.name).join(", ") || "none"
    }. Logistics slots: ${slots}. Summary rows: ${summaries}.`,
  );
  return { slots, summaries };
}

async function main() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.error("Missing MONGODB_URI in .env");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  await migrateTransportationSummaryIndex();

  const vehicles = await Vehicle.find();
  const claimed = new Set();
  const minibuses = [];
  const medibuses = [];
  for (const vehicle of vehicles) {
    const name = vehicle.name || "";
    if (MINIBUS.test(name)) {
      minibuses.push(vehicle);
      claimed.add(idOf(vehicle));
    }
  }
  for (const vehicle of vehicles) {
    const name = vehicle.name || "";
    if (claimed.has(idOf(vehicle))) continue;
    if (MEDIBUS.test(name)) medibuses.push(vehicle);
  }

  await mergeGroup(minibuses, "minibus");
  await mergeGroup(medibuses, "medibus");

  const totals = await backfillTransportationSummaries();
  console.log(
    `Summary fill. Logistics cards: ${totals.logistics}. Inserted: ${totals.inserted}. Updated: ${totals.updated}. Skipped: ${totals.skipped}.`,
  );

  const domainResult = await TransportationSummary.updateMany(
    { domain: { $ne: DEFAULT_DOMAIN } },
    { $set: { domain: DEFAULT_DOMAIN } },
  );
  console.log(`Summary domain set to ${DEFAULT_DOMAIN}: ${domainResult.modifiedCount || 0}.`);
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
