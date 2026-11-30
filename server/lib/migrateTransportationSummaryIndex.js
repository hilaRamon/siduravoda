import TransportationSummary from "../models/TransportationSummary.js";

function isIndexMissing(error) {
  return error?.code === 27 || error?.codeName === "IndexNotFound";
}

/**
 * Drop the one-ride-per-vehicle-per-hour index, then sync the slot index.
 * A transportation vehicle can be saved again at the same time, including
 * a second ride whose exit time is null.
 */
export async function migrateTransportationSummaryIndex() {
  try {
    await TransportationSummary.collection.dropIndex(
      "date_1_vehicle_id_1_departure_time_1",
    );
  } catch (error) {
    if (!isIndexMissing(error)) throw error;
  }
  await TransportationSummary.syncIndexes();
}
