import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import TransportationRequest from "../models/TransportationRequest.js";
import TransportationSummary from "../models/TransportationSummary.js";
import {
  deleteLinkedTransportation,
  reopenRequest,
} from "../services/transportationRequestService.js";
import { deleteTransportationSummary } from "../services/transportationSummaryService.js";
import { validateLinkedDeletion } from "./transportationDeletion.js";

const requestId = "64b000000000000000000001";
const firstId = "64b000000000000000000011";
const secondId = "64b000000000000000000012";
const selected = { id: firstId, request_id: requestId };

function query(value) {
  const result = Promise.resolve(value);
  const chain = {
    session: () => chain,
    lean: () => chain,
    exec: () => result,
    then: (resolve, reject) => result.then(resolve, reject),
  };
  return chain;
}

describe("linked transportation deletion", () => {
  let request;
  let rows;
  let failRequestUpdate;

  beforeEach(() => {
    request = {
      _id: requestId,
      status: "done",
      completed_at: new Date("2026-12-28"),
      cancelled_at: null,
    };
    rows = [
      { _id: firstId, request_id: requestId },
      { _id: secondId, request_id: requestId },
    ];
    failRequestUpdate = false;

    const asDocument = () => {
      if (!request) return null;
      const copy = { ...request };
      return { ...copy, toJSON: () => ({ ...copy, id: requestId }) };
    };

    mock.method(mongoose.connection, "getClient", () => ({
      topology: { description: { type: "Single" } },
    }));
    mock.method(TransportationRequest, "findById", () => {
      const doc = asDocument();
      const chain = query(doc);
      chain.lean = () => query(request ? { ...request } : null);
      return chain;
    });
    mock.method(TransportationRequest, "findOneAndUpdate", (filter, update) => {
      if (!request || (filter.status && request.status !== filter.status) || request.deletion_lock) {
        return query(null);
      }
      Object.assign(request, update.$set);
      return query(asDocument());
    });
    mock.method(TransportationRequest, "updateOne", async (filter, update) => {
      if (
        filter["deletion_lock.token"] &&
        request.deletion_lock?.token !== filter["deletion_lock.token"]
      ) return;
      if (update.$set?.status && failRequestUpdate) {
        failRequestUpdate = false;
        throw new Error("write failed");
      }
      if (update.$set) Object.assign(request, update.$set);
      if (update.$unset) delete request.deletion_lock;
    });
    mock.method(TransportationSummary, "find", () => query(rows.map((row) => ({ ...row }))));
    mock.method(TransportationSummary, "deleteMany", async (filter) => {
      const ids = filter._id.$in;
      const before = rows.length;
      rows = rows.filter((row) => !ids.includes(row._id));
      return { deletedCount: before - rows.length };
    });
    mock.method(TransportationSummary, "findByIdAndDelete", async (id) => {
      const row = rows.find((item) => item._id === id);
      rows = rows.filter((item) => item._id !== id);
      return row || null;
    });
    mock.method(TransportationSummary.collection, "replaceOne", async (filter, row) => {
      rows = rows.filter((item) => item._id !== filter._id);
      rows.push({ ...row });
    });
  });

  afterEach(() => mock.restoreAll());

  it("deletes one of several transportations and keeps the request done", async () => {
    await deleteLinkedTransportation(selected, "single");
    assert.deepEqual(rows.map((row) => row._id), [secondId]);
    assert.equal(request.status, "done");
    assert.equal(request.deletion_lock, undefined);
  });

  it("cancels the request and deletes all linked transportations", async () => {
    await deleteLinkedTransportation(selected, "cancel_all");
    assert.equal(rows.length, 0);
    assert.equal(request.status, "cancelled");
    assert.ok(request.cancelled_at instanceof Date);
  });

  for (const action of ["reopen", "cancel_all"]) {
    it(`applies ${action} when deleting the last transportation`, async () => {
      rows = rows.slice(0, 1);
      await deleteLinkedTransportation(selected, action);
      assert.equal(rows.length, 0);
      if (action === "reopen") {
        assert.equal(request.status, "pending");
        assert.equal(request.completed_at, null);
      } else {
        assert.equal(request.status, "cancelled");
      }
    });
  }

  it("rejects stale and concurrent deletions without deleting anything", async () => {
    await assert.rejects(deleteLinkedTransportation(selected, "reopen"), { status: 409 });
    request.deletion_lock = { token: "other" };
    await assert.rejects(deleteLinkedTransportation(selected, "single"), { status: 409 });
    delete request.deletion_lock;
    rows = rows.slice(0, 1);
    await assert.rejects(deleteLinkedTransportation(selected, "single"), { status: 409 });
    assert.equal(rows.length, 1);
    assert.equal(request.status, "done");
    assert.equal(request.deletion_lock, undefined);
  });

  it("restores data when a non-transactional write fails", async () => {
    failRequestUpdate = true;
    await assert.rejects(deleteLinkedTransportation(selected, "cancel_all"), /write failed/);
    assert.equal(rows.length, 2);
    assert.equal(request.status, "done");
    assert.equal(request.deletion_lock, undefined);
  });

  it("deletes ordinary transportations and transportations whose request is missing", async () => {
    await deleteTransportationSummary(firstId);
    assert.equal(rows.length, 1);
    request = null;
    await deleteLinkedTransportation({ id: secondId, request_id: requestId }, undefined);
    assert.equal(rows.length, 0);
  });

  it("reopens only cancelled requests", async () => {
    await assert.rejects(reopenRequest(requestId), { status: 409 });
    request.status = "pending";
    await assert.rejects(reopenRequest(requestId), { status: 409 });
    request.status = "cancelled";
    request.cancelled_at = new Date();
    await reopenRequest(requestId);
    assert.equal(request.status, "pending");
    assert.equal(request.cancelled_at, null);
    assert.equal(request.completed_at, null);
  });

  it("rejects missing or unknown deletion actions", () => {
    assert.equal(validateLinkedDeletion({ status: "done", count: 1 }).status, 409);
    assert.equal(
      validateLinkedDeletion({ action: "unknown", status: "done", count: 1 }).status,
      400,
    );
  });
});
