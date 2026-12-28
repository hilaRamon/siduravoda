const SLOTS = ["vehicle_id", "vehicle_id_2", "vehicle_id_3"];

export function transportationUseCount({
  vehicleId,
  logisticsRows = [],
  summaryRows = [],
}) {
  if (!vehicleId) return 0;
  let count = 0;
  for (const row of logisticsRows) {
    for (const slot of SLOTS) {
      if (row[slot] === vehicleId) count += 1;
    }
  }
  for (const row of summaryRows) {
    if ((row.source === "manual" || row.source === "request") && row.vehicle_id === vehicleId) count += 1;
  }
  return count;
}

export function needsTransportationAmountConfirm(vehicle, countBefore) {
  if (vehicle?.is_transportation !== true) return false;
  const amount = Number(vehicle.amount);
  if (!Number.isInteger(amount) || amount < 1) return false;
  return countBefore + 1 > amount;
}

export function transportationAmountMessage(vehicle, countBefore) {
  return `${vehicle.name} כבר משובץ ${countBefore} פעמים היום, והכמות היא ${vehicle.amount}. לשבץ בכל זאת?`;
}
