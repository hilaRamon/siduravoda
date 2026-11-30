import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  needsTransportationAmountConfirm,
  transportationUseCount,
} from "../../src/lib/transportationUse.js";
import {
  departureChangeAllowed,
  isSummaryRowVisible,
  selectVisibleSummaries,
  isTransportationVehicle,
  normalizeDomain,
  normalizeInvitedFrom,
  normalizeNotes,
  planLogisticsInsert,
  planManualInsert,
} from "./transportationSummary.js";

describe("transportation amount", () => {
  const logisticsRows = [
    { workplace_id: "a", vehicle_id: "bus-1", vehicle_id_2: "bus-1" },
    { workplace_id: "b", vehicle_id: "bus-2" },
  ];
  const summaryRows = [
    { source: "manual", vehicle_id: "bus-1" },
    { source: "logistics", vehicle_id: "bus-1" },
  ];

  it("counts logistics pickers and manual rows, not logistics summary rows", () => {
    assert.equal(
      transportationUseCount({
        vehicleId: "bus-1",
        logisticsRows,
        summaryRows,
      }),
      3,
    );
  });

  it("asks only when the next use would pass the amount", () => {
    const vehicle = { is_transportation: true, amount: 3, name: "מיניבוס" };
    assert.equal(needsTransportationAmountConfirm(vehicle, 2), false);
    assert.equal(needsTransportationAmountConfirm(vehicle, 3), true);
    assert.equal(
      needsTransportationAmountConfirm({ is_transportation: false, amount: 1 }, 0),
      false,
    );
  });
});

describe("domain and notes", () => {
  it("keeps an empty value and the four domains", () => {
    assert.equal(normalizeDomain(null), "עבודה");
    assert.equal(normalizeDomain(""), "");
    assert.equal(normalizeDomain("  "), "");
    assert.equal(normalizeDomain("עבודה"), "עבודה");
    assert.equal(normalizeDomain(' סופ"ש '), 'סופ"ש');
    assert.equal(normalizeDomain("חברתי"), "חברתי");
    assert.equal(normalizeDomain("מחזורי"), "מחזורי");
    assert.equal(normalizeDomain("אחר"), null);
  });

  it("trims notes and turns a missing value into an empty string", () => {
    assert.equal(normalizeNotes(null), "");
    assert.equal(normalizeNotes("  להביא מים  "), "להביא מים");
  });
});

describe("invited from", () => {
  it("stores nothing for a blank name or the usual person", () => {
    assert.equal(normalizeInvitedFrom(null), "");
    assert.equal(normalizeInvitedFrom("   "), "");
    assert.equal(normalizeInvitedFrom("קבלן קבוע", "קבלן קבוע"), "");
    assert.equal(normalizeInvitedFrom("  קבלן קבוע  ", "קבלן קבוע"), "");
  });

  it("keeps a different name, trimmed", () => {
    assert.equal(normalizeInvitedFrom("  קבלן אחר  ", "קבלן קבוע"), "קבלן אחר");
  });
});

describe("isTransportationVehicle", () => {
  it("is true only when the flag is saved as true", () => {
    assert.equal(isTransportationVehicle({ is_transportation: true }), true);
    assert.equal(isTransportationVehicle({ is_transportation: false, name: "מיניבוס" }), false);
    assert.equal(isTransportationVehicle({ name: "מידיבוס" }), false);
    assert.equal(isTransportationVehicle(null), false);
  });
});

describe("planLogisticsInsert", () => {
  const base = {
    date: "2026-11-26",
    vehicleId: "bus-1",
    exitTime: "07:10",
    workplaceName: "לול הנגב",
    logisticsId: "log-1",
    slot: "vehicle_id",
    existingRows: [],
  };

  it("inserts one logistics row with the workplace and exit time", () => {
    const plan = planLogisticsInsert(base);
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.source, "logistics");
    assert.equal(plan.values.logistics_id, "log-1");
    assert.equal(plan.values.slot, "vehicle_id");
    assert.equal(plan.values.destination, "לול הנגב");
    assert.equal(plan.values.departure_time, "07:10");
    assert.equal(plan.values.assembly, "טצ");
    assert.equal(plan.values.return_time, "11:45");
    assert.equal(plan.values.domain, "עבודה");
    assert.equal(plan.values.notes, undefined);
    assert.equal(plan.values.invited_from, "");
  });

  it("uses 06:35 when logistics has no exit time", () => {
    const plan = planLogisticsInsert({ ...base, exitTime: "" });
    assert.equal(plan.values.departure_time, "06:35");
  });

  it("uses 12:00 on a day that is not Thursday", () => {
    const plan = planLogisticsInsert({ ...base, date: "2026-11-30" });
    assert.equal(plan.values.departure_time, "07:10");
    assert.equal(plan.values.return_time, "12:00");
  });

  it("uses 07:30 on Sunday when logistics has no exit time", () => {
    const plan = planLogisticsInsert({
      ...base,
      date: "2026-11-29",
      exitTime: "",
    });
    assert.equal(plan.values.departure_time, "07:30");
    assert.equal(plan.values.return_time, "12:00");
  });

  it("leaves an existing logistics row when the workplace and hour match", () => {
    const plan = planLogisticsInsert({
      ...base,
      existingRows: [
        {
          id: "row-1",
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "logistics",
          logistics_id: "log-1",
          slot: "vehicle_id",
          destination: "לול הנגב",
          departure_time: "07:10",
        },
      ],
    });
    assert.deepEqual(plan, { action: "skip", reason: "exists" });
  });

  it("updates the departure time when the logistics hour changes", () => {
    const plan = planLogisticsInsert({
      ...base,
      exitTime: "08:20",
      existingRows: [
        {
          id: "row-1",
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "logistics",
          logistics_id: "log-1",
          slot: "vehicle_id",
          destination: "לול הנגב",
          departure_time: "07:10",
        },
      ],
    });
    assert.deepEqual(plan, {
      action: "update",
      id: "row-1",
      values: { departure_time: "08:20" },
    });
  });

  it("leaves the inviter unchanged when logistics changes the hour", () => {
    const plan = planLogisticsInsert({
      ...base,
      exitTime: "08:20",
      existingRows: [
        {
          id: "row-1",
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "logistics",
          logistics_id: "log-1",
          slot: "vehicle_id",
          destination: "לול הנגב",
          departure_time: "07:10",
          invited_from: "קבלן אחר",
        },
      ],
    });
    assert.deepEqual(plan, {
      action: "update",
      id: "row-1",
      values: { departure_time: "08:20" },
    });
  });

  it("updates the destination when the workplace changes", () => {
    const plan = planLogisticsInsert({
      ...base,
      workplaceName: "רפת",
      existingRows: [
        {
          id: "row-1",
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "logistics",
          logistics_id: "log-1",
          slot: "vehicle_id",
          destination: "לול הנגב",
          departure_time: "07:10",
        },
      ],
    });
    assert.deepEqual(plan, {
      action: "update",
      id: "row-1",
      values: { destination: "רפת" },
    });
  });

  it("updates the departure time even when another ride uses that hour", () => {
    const plan = planLogisticsInsert({
      ...base,
      exitTime: "09:00",
      workplaceName: "רפת",
      existingRows: [
        {
          id: "row-1",
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "logistics",
          logistics_id: "log-1",
          slot: "vehicle_id",
          destination: "לול הנגב",
          departure_time: "07:10",
        },
        {
          id: "row-2",
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "manual",
          departure_time: "09:00",
        },
      ],
    });
    assert.deepEqual(plan, {
      action: "update",
      id: "row-1",
      values: { destination: "רפת", departure_time: "09:00" },
    });
  });

  it("inserts when a manual row already uses that hour", () => {
    const plan = planLogisticsInsert({
      ...base,
      existingRows: [
        {
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "manual",
          departure_time: "07:10",
        },
      ],
    });
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.departure_time, "07:10");
  });

  it("inserts a second slot when the vehicle already has a logistics row at that hour", () => {
    const plan = planLogisticsInsert({
      ...base,
      logisticsId: "log-2",
      slot: "vehicle_id",
      existingRows: [
        {
          id: "row-1",
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "logistics",
          logistics_id: "log-1",
          slot: "vehicle_id",
          destination: "רפת",
          departure_time: "07:10",
        },
      ],
    });
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.logistics_id, "log-2");
    assert.equal(plan.values.departure_time, "07:10");
  });

  it("attaches the only unlinked logistics row for that vehicle and day", () => {
    const plan = planLogisticsInsert({
      ...base,
      workplaceName: "רפת",
      existingRows: [
        {
          id: "row-1",
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "logistics",
          destination: "לול הנגב",
          departure_time: "07:10",
        },
      ],
    });
    assert.deepEqual(plan, {
      action: "update",
      id: "row-1",
      values: {
        destination: "רפת",
        logistics_id: "log-1",
        slot: "vehicle_id",
      },
    });
  });

  it("inserts when the same vehicle already has a manual row at another hour", () => {
    const plan = planLogisticsInsert({
      ...base,
      existingRows: [
        {
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "manual",
          departure_time: "09:00",
        },
      ],
    });
    assert.equal(plan.action, "insert");
  });
});

describe("planManualInsert", () => {
  it("rejects a vehicle that is not marked transportation", () => {
    const plan = planManualInsert({
      date: "2026-11-26",
      vehicleId: "car-1",
      departureTime: "08:00",
      isTransportation: false,
      existingRows: [],
    });
    assert.deepEqual(plan, { action: "reject", reason: "not-transportation" });
  });

  it("creates a row for a transportation vehicle that is not on logistics", () => {
    const plan = planManualInsert({
      date: "2026-11-26",
      vehicleId: "bus-1",
      departureTime: "08:00",
      isTransportation: true,
      existingRows: [],
    });
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.source, "manual");
    assert.equal(plan.values.destination, "");
    assert.equal(plan.values.departure_time, "08:00");
    assert.equal(plan.values.assembly, "טצ");
    assert.equal(plan.values.return_time, "11:45");
    assert.equal(plan.values.domain, "עבודה");
    assert.equal(plan.values.notes, "");
    assert.equal(plan.values.invited_from, "");
  });

  it("uses 12:00 when the day is not Thursday and no return time is sent", () => {
    const plan = planManualInsert({
      date: "2026-11-30",
      vehicleId: "bus-1",
      departureTime: "08:00",
      isTransportation: true,
      existingRows: [],
    });
    assert.equal(plan.values.return_time, "12:00");
  });

  it("keeps the values the user typed instead of the defaults", () => {
    const plan = planManualInsert({
      date: "2026-11-26",
      vehicleId: "bus-1",
      departureTime: "09:15",
      isTransportation: true,
      assembly: "צומת",
      destination: "לול הנגב",
      returnTime: "13:30",
      domain: 'סופ"ש',
      notes: "להביא מים",
      existingRows: [],
    });
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.assembly, "צומת");
    assert.equal(plan.values.destination, "לול הנגב");
    assert.equal(plan.values.departure_time, "09:15");
    assert.equal(plan.values.return_time, "13:30");
    assert.equal(plan.values.domain, 'סופ"ש');
    assert.equal(plan.values.notes, "להביא מים");
    assert.equal(plan.values.invited_from, "");
  });

  it("stores another inviter, trimmed", () => {
    const plan = planManualInsert({
      date: "2026-11-26",
      vehicleId: "bus-1",
      departureTime: "09:15",
      isTransportation: true,
      invitedFrom: "  קבלן אחר  ",
      existingRows: [],
    });
    assert.equal(plan.values.invited_from, "קבלן אחר");
  });

  it("inserts a second row at the same hour", () => {
    const plan = planManualInsert({
      date: "2026-11-26",
      vehicleId: "bus-1",
      departureTime: "08:00",
      isTransportation: true,
      existingRows: [
        {
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "manual",
          departure_time: "08:00",
        },
      ],
    });
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.departure_time, "08:00");
  });

  it("keeps a null return time when the exit time is set", () => {
    const plan = planManualInsert({
      date: "2026-11-30",
      vehicleId: "bus-1",
      departureTime: "08:00",
      returnTime: null,
      isTransportation: true,
      existingRows: [],
    });
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.departure_time, "08:00");
    assert.equal(plan.values.return_time, null);
  });

  it("keeps a null exit time when the return time is set", () => {
    const plan = planManualInsert({
      date: "2026-11-30",
      vehicleId: "bus-1",
      departureTime: "",
      returnTime: "13:00",
      isTransportation: true,
      existingRows: [],
    });
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.departure_time, null);
    assert.equal(plan.values.return_time, "13:00");
  });

  it("rejects a ride with neither time", () => {
    const plan = planManualInsert({
      date: "2026-11-30",
      vehicleId: "bus-1",
      departureTime: null,
      returnTime: null,
      isTransportation: true,
      existingRows: [],
    });
    assert.deepEqual(plan, { action: "reject", reason: "time-required" });
  });

  it("inserts a second ride with no exit time", () => {
    const plan = planManualInsert({
      date: "2026-11-30",
      vehicleId: "bus-1",
      departureTime: null,
      returnTime: "12:00",
      isTransportation: true,
      existingRows: [
        {
          date: "2026-11-30",
          vehicle_id: "bus-1",
          source: "manual",
          departure_time: null,
        },
      ],
    });
    assert.equal(plan.action, "insert");
    assert.equal(plan.values.departure_time, null);
    assert.equal(plan.values.return_time, "12:00");
  });

  it("allows a second row at a different hour", () => {
    const plan = planManualInsert({
      date: "2026-11-26",
      vehicleId: "bus-1",
      departureTime: "10:00",
      isTransportation: true,
      existingRows: [
        {
          date: "2026-11-26",
          vehicle_id: "bus-1",
          source: "logistics",
          departure_time: "08:00",
        },
      ],
    });
    assert.equal(plan.action, "insert");
  });
});

describe("summary row visibility", () => {
  it("hides every row when the vehicle is not transportation", () => {
    assert.equal(
      isSummaryRowVisible({
        source: "manual",
        isTransportation: false,
        assigned: true,
      }),
      false,
    );
  });

  it("shows a manual row even when the vehicle is not assigned", () => {
    assert.equal(
      isSummaryRowVisible({
        source: "manual",
        isTransportation: true,
        assigned: false,
      }),
      true,
    );
  });

  it("hides a logistics row when the vehicle is cleared from logistics", () => {
    assert.equal(
      isSummaryRowVisible({
        source: "logistics",
        isTransportation: true,
        assigned: false,
      }),
      false,
    );
  });

  it("shows a linked logistics row while that slot still has the vehicle", () => {
    assert.equal(
      isSummaryRowVisible({
        source: "logistics",
        isTransportation: true,
        assigned: true,
        logisticsId: "log-1",
        vehicleId: "bus-1",
        slotVehicleId: "bus-1",
      }),
      true,
    );
  });

  it("hides a linked logistics row when that slot has another vehicle", () => {
    assert.equal(
      isSummaryRowVisible({
        source: "logistics",
        isTransportation: true,
        assigned: true,
        logisticsId: "log-1",
        vehicleId: "bus-1",
        slotVehicleId: "bus-2",
      }),
      false,
    );
  });

  it("judges a logistics row only against the logistics of its own day", () => {
    const rows = [
      {
        id: "other-day",
        date: "2026-11-26",
        source: "logistics",
        is_transportation: true,
        vehicle_id: "bus-1",
        logistics_id: null,
      },
      {
        id: "same-day",
        date: "2026-11-27",
        source: "logistics",
        is_transportation: true,
        vehicle_id: "bus-1",
        logistics_id: "log-2",
        slot: "vehicle_id",
      },
    ];
    const logistics = [
      { id: "log-1", date: "2026-11-26", vehicle_id: "bus-2" },
      { id: "log-2", date: "2026-11-27", vehicle_id: "bus-1" },
    ];
    const visible = selectVisibleSummaries(rows, logistics);
    assert.deepEqual(
      visible.map((row) => row.id),
      ["same-day"],
    );
  });
});

describe("departureChangeAllowed", () => {
  const rows = [
    {
      id: "a",
      date: "2026-11-26",
      vehicle_id: "bus-1",
      departure_time: "08:00",
    },
    {
      id: "b",
      date: "2026-11-26",
      vehicle_id: "bus-1",
      departure_time: "10:00",
    },
  ];

  it("allows an hour already used by the same vehicle that day", () => {
    assert.equal(
      departureChangeAllowed(rows, {
        id: "b",
        date: "2026-11-26",
        vehicleId: "bus-1",
        departureTime: "08:00",
      }),
      true,
    );
  });

  it("allows keeping the row's own hour", () => {
    assert.equal(
      departureChangeAllowed(rows, {
        id: "a",
        date: "2026-11-26",
        vehicleId: "bus-1",
        departureTime: "08:00",
      }),
      true,
    );
  });

  it("allows clearing the exit time when no other ride has none", () => {
    assert.equal(
      departureChangeAllowed(rows, {
        id: "a",
        date: "2026-11-26",
        vehicleId: "bus-1",
        departureTime: null,
      }),
      true,
    );
  });

  it("allows a second ride with no exit time", () => {
    assert.equal(
      departureChangeAllowed(
        [
          ...rows,
          {
            id: "c",
            date: "2026-11-26",
            vehicle_id: "bus-1",
            departure_time: null,
          },
        ],
        {
          id: "a",
          date: "2026-11-26",
          vehicleId: "bus-1",
          departureTime: "",
        },
      ),
      true,
    );
  });
});
