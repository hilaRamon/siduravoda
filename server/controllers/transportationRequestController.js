import {
  TransportationRequestError,
  cancelRequest,
  completeRequest,
  getRequest,
  listPendingRequests,
  listRequests,
  reopenRequest,
  upsertExternalRequest,
} from "../services/transportationRequestService.js";

function handleError(res, next, error) {
  if (error instanceof TransportationRequestError) {
    return res.status(error.status).json({ message: error.message });
  }
  return next(error);
}

export async function ingest(req, res, next) {
  try {
    const { request, created } = await upsertExternalRequest(req.body || {});
    return res.status(created ? 201 : 200).json({
      id: request.id,
      external_id: request.external_id,
      status: request.status,
      created,
    });
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function listPending(_req, res, next) {
  try {
    return res.json(await listPendingRequests());
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function list(req, res, next) {
  try {
    return res.json(await listRequests(req.query));
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function getById(req, res, next) {
  try {
    return res.json(await getRequest(req.params.id));
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function complete(req, res, next) {
  try {
    return res.json(await completeRequest(req.params.id, req.body || {}));
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function reopen(req, res, next) {
  try {
    return res.json(await reopenRequest(req.params.id));
  } catch (error) {
    return handleError(res, next, error);
  }
}

export async function cancel(req, res, next) {
  try {
    return res.json(await cancelRequest(req.params.id));
  } catch (error) {
    return handleError(res, next, error);
  }
}
