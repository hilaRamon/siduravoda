import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeExternalRequest, planExternalUpsert } from "./transportationRequest.js";
import { findVehicleByType, isSummaryRowVisible } from "./transportationSummary.js";
import {
  prefillRequestLines,
  requestLineError,
  requestLinePayload,
} from "../../src/lib/transportationRequest.js";

const baseBody = {
  external_id: "order-1",
  requester_name: "  דני כהן ",
  passengers: 40,
  vehicle_type: "Midibus",
  outbound: { date: "2027-01-12", time: "07:30", pickup: "בית הספר", destination: "ירושלים" },
};

describe("normalizeExternalRequest", () => {
  it("trims text, lowercases the vehicle type, and drops an empty return leg", () => {
    const { values, error } = normalizeExternalRequest({ ...baseBody, inbound: {} });
    assert.equal(error, undefined);
    assert.equal(values.requester_name, "דני כהן");
    assert.equal(values.vehicle_type, "midibus");
    assert.equal(values.passengers, 40);
    assert.equal(values.outbound.destination, "ירושלים");
    assert.equal(values.inbound, null);
  });

  it("requires external_id and an outbound date", () => {
    assert.ok(normalizeExternalRequest({ ...baseBody, external_id: " " }).error);
    assert.ok(normalizeExternalRequest({ ...baseBody, outbound: { time: "07:30" } }).error);
  });

  it("rejects a bad time, passenger count, or vehicle type", () => {
    assert.ok(
      normalizeExternalRequest({ ...baseBody, outbound: { ...baseBody.outbound, time: "7:30" } })
        .error,
    );
    assert.ok(normalizeExternalRequest({ ...baseBody, passengers: 0 }).error);
    assert.ok(normalizeExternalRequest({ ...baseBody, passengers: 2.5 }).error);
    assert.ok(normalizeExternalRequest({ ...baseBody, vehicle_type: "bus" }).error);
  });

  it("requires a date on a return leg that has other details", () => {
    assert.ok(
      normalizeExternalRequest({ ...baseBody, inbound: { time: "16:00" } }).error,
    );
  });

  it("accepts a request without passengers or vehicle type", () => {
    const { values } = normalizeExternalRequest({
      external_id: "order-2",
      outbound: { date: "2027-01-12" },
    });
    assert.equal(values.passengers, null);
    assert.equal(values.vehicle_type, "");
  });
});

describe("planExternalUpsert", () => {
  it("creates a new request, updates a pending one, and leaves a handled one", () => {
    assert.equal(planExternalUpsert(null), "create");
    assert.equal(planExternalUpsert({ status: "pending" }), "update");
    assert.equal(planExternalUpsert({ status: "done" }), "skip");
    assert.equal(planExternalUpsert({ status: "cancelled" }), "skip");
  });
});

describe("findVehicleByType", () => {
  const vehicles = [
    { id: "car", name: "טויוטה", is_transportation: false },
    { id: "mini-off", name: "מיניבוס ישן", is_transportation: false },
    { id: "mini", name: "מיניבוס", is_transportation: true },
    { id: "midi", name: "Midibus 30", is_transportation: true },
  ];

  it("matches Hebrew and English names among transportation vehicles only", () => {
    assert.equal(findVehicleByType(vehicles, "minibus").id, "mini");
    assert.equal(findVehicleByType(vehicles, "midibus").id, "midi");
  });

  it("returns null for an unknown type or no match", () => {
    assert.equal(findVehicleByType(vehicles, ""), null);
    assert.equal(findVehicleByType([vehicles[0]], "minibus"), null);
  });
});

describe("request summary rows", () => {
  it("shows a request row like a manual row", () => {
    assert.equal(
      isSummaryRowVisible({ source: "request", isTransportation: true, assigned: false }),
      true,
    );
  });
});

describe("prefillRequestLines", () => {
  const request = {
    suggested_vehicle_id: "midi",
    trip_type: "חברתי",
    outbound: { date: "2027-01-12", time: "07:30", pickup: "בית הספר", destination: "ירושלים", notes: "להביא מים" },
  };

  it("builds one line with the return time when the return is the same day", () => {
    const lines = prefillRequestLines({
      ...request,
      inbound: { date: "2027-01-12", time: "16:00", pickup: "ירושלים", destination: "בית הספר", notes: "שער צפוני" },
    });
    assert.equal(lines.length, 1);
    assert.equal(lines[0].vehicleId, "midi");
    assert.equal(lines[0].assembly, "בית הספר");
    assert.equal(lines[0].departureTime, "07:30");
    assert.equal(lines[0].returnTime, "16:00");
    assert.equal(lines[0].domain, "חברתי");
    assert.equal(lines[0].notes, "להביא מים | חזור: שער צפוני");
  });

  it("adds a second line when the return is on another day", () => {
    const lines = prefillRequestLines({
      ...request,
      inbound: { date: "2027-01-14", time: "15:00", pickup: "ירושלים", destination: "בית הספר", notes: "" },
    });
    assert.equal(lines.length, 2);
    assert.equal(lines[0].returnTime, null);
    assert.equal(lines[1].date, "2027-01-14");
    assert.equal(lines[1].departureTime, null);
    assert.equal(lines[1].returnTime, "15:00");
    assert.equal(lines[1].assembly, "ירושלים");
    assert.notEqual(lines[0].key, lines[1].key);
  });

  it("falls back to עבודה and טצ when the request does not say", () => {
    const [line] = prefillRequestLines({
      outbound: { date: "2027-01-12", time: "08:00" },
      trip_type: "טיול",
    });
    assert.equal(line.domain, "עבודה");
    assert.equal(line.assembly, "טצ");
    assert.equal(line.vehicleId, "");
  });
});

describe("request lines", () => {
  const line = {
    date: "2027-01-12",
    vehicleId: "midi",
    departureTime: "07:30",
    returnTime: null,
    assembly: "טצ",
    destination: "ירושלים",
    domain: "עבודה",
    notes: "",
    invitedFrom: "",
  };

  it("needs a date, a vehicle, and at least one time", () => {
    assert.equal(requestLineError(line), "");
    assert.ok(requestLineError({ ...line, date: "" }));
    assert.ok(requestLineError({ ...line, vehicleId: "" }));
    assert.ok(requestLineError({ ...line, departureTime: null }));
  });

  it("sends the fields the manual ride endpoint expects", () => {
    assert.deepEqual(requestLinePayload(line), {
      date: "2027-01-12",
      vehicle_id: "midi",
      assembly: "טצ",
      destination: "ירושלים",
      departure_time: "07:30",
      return_time: null,
      domain: "עבודה",
      notes: "",
      invited_from: "",
    });
  });
});
