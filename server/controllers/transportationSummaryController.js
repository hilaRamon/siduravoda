import {
  TransportationSummaryError,
  listTransportationSummaries,
  createManualTransportationSummary,
  updateTransportationSummary,
  deleteTransportationSummary,
} from "../services/transportationSummaryService.js";

import * as transportationSummaryRepository from "../repositories/transportationSummaryRepository.js";
import {
  TransportationRequestError,
  deleteLinkedTransportation,
} from "../services/transportationRequestService.js";

function handleError(res, next, error) {
  if (error instanceof TransportationSummaryError) {
    return res.status(error.status).json({ message: error.message });
  }
  return next(error);
}

export async function list(req, res, next) {
  try {
    const items = await listTransportationSummaries(req.query);
    return res.json(items);
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function create(req, res, next) {
  try {
    const item = await createManualTransportationSummary(req.body || {});
    return res.status(201).json(item);
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function update(req, res, next) {
  try {
    const item = await updateTransportationSummary(req.params.id, req.body || {});
    return res.json(item);
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function remove(req, res, next) {
  try {
    const action = req.query.request_action;
    if (action !== undefined && !["single", "reopen", "cancel_all"].includes(action)) {
      throw new TransportationSummaryError("פעולת מחיקה לא חוקית", 400);
    }
    const summary = await transportationSummaryRepository.findById(req.params.id);
    if (summary?.request_id) {
      await deleteLinkedTransportation(summary, action);
    } else {
      await deleteTransportationSummary(req.params.id);
    }
    return res.status(204).send();
  } catch (error) {
    if (error instanceof TransportationRequestError) {
      return res.status(error.status).json({ message: error.message });
    }
    return handleError(res, next, error);
  }
}
