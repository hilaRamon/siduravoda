import { useDeferredValue, useEffect, useState } from "react";
import { ArrowRight, Check, Copy, Loader2, Plus, X } from "lucide-react";
import { confirmAlert } from "@/components/AppAlert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DomainField,
  RideTimeField,
  VehicleField,
  formTimeClass,
  formatSummaryDate,
} from "@/components/reports/transportationFields";
import {
  useCancelTransportationRequest,
  useCompleteTransportationRequest,
  useReopenTransportationRequest,
  useTransportationRequest,
  useTransportationRequests,
} from "@/queries/transportationRequestQueries";
import {
  VEHICLE_TYPE_LABELS,
  copyRequestLine,
  emptyRequestLine,
  prefillRequestLines,
  requestLineError,
  requestLinePayload,
} from "@/lib/transportationRequest";
import { REQUEST_STATUS_LABELS } from "@/lib/transportationRequestExport";
import { normalizeInvitedFrom } from "@/lib/invitedFrom";

const STATUS_CLASSES = {
  pending: "bg-amber-100 text-amber-800",
  done: "bg-green-100 text-green-800",
  cancelled: "bg-muted text-muted-foreground",
};

const labelClass = "text-xs font-medium text-muted-foreground mb-1 block";

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_CLASSES[status] || ""}`}
    >
      {REQUEST_STATUS_LABELS[status] || status}
    </span>
  );
}

function Phone({ value }) {
  if (!value) return null;
  return (
    <bdi dir="ltr" className="mr-1 text-muted-foreground">
      {value}
    </bdi>
  );
}

function LegRow({ label, leg }) {
  if (!leg) {
    return (
      <p className="text-sm">
        <span className="font-medium">{label}:</span>{" "}
        <span className="text-muted-foreground">ללא</span>
      </p>
    );
  }
  const route = [leg.pickup, leg.destination].filter(Boolean).join(" ← ");
  return (
    <p className="text-sm">
      <span className="font-medium">{label}:</span>{" "}
      <span dir="ltr">{formatSummaryDate(leg.date)}</span>
      {leg.time ? (
        <>
          {" "}
          <span dir="ltr">{leg.time}</span>
        </>
      ) : null}
      {route ? <span> · {route}</span> : null}
      {leg.notes ? <span className="text-muted-foreground"> · {leg.notes}</span> : null}
    </p>
  );
}

/** Everything the requester filled in on the ordering site. */
export function RequestInfo({ request, showStatus = false }) {
  const tags = [
    request.passengers ? `${request.passengers} נוסעים` : "",
    VEHICLE_TYPE_LABELS[request.vehicle_type] || "",
    request.trip_type || "",
  ].filter(Boolean);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          <span className="font-semibold">{request.requester_name || "ללא שם"}</span>{" "}
          <Phone value={request.requester_phone} />
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((tag) => (
            <span key={tag} className="rounded-full bg-secondary px-2 py-0.5 text-xs">
              {tag}
            </span>
          ))}
          {showStatus ? <StatusBadge status={request.status} /> : null}
        </div>
      </div>
      {request.purpose ? (
        <p className="text-sm">
          <span className="font-medium">מטרה:</span> {request.purpose}
        </p>
      ) : null}
      {request.contact_name || request.contact_phone ? (
        <p className="text-sm">
          <span className="font-medium">איש קשר:</span> {request.contact_name}{" "}
          <Phone value={request.contact_phone} />
        </p>
      ) : null}
      <LegRow label="הלוך" leg={request.outbound} />
      <LegRow label="חזור" leg={request.inbound} />
    </div>
  );
}

function RequestLineEditor({ index, line, vehicles, onChange, onCopy, onRemove, canRemove }) {
  const set = (patch) => onChange({ ...line, ...patch });
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold">הסעה {index + 1}</p>
        <div className="flex items-center gap-1">
          <Button type="button" variant="ghost" size="sm" className="h-7 px-2" onClick={onCopy}>
            <Copy size={14} className="ml-1" />
            שכפל
          </Button>
          {canRemove ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-muted-foreground hover:text-destructive"
              aria-label="הסר הסעה"
              onClick={onRemove}
            >
              <X size={14} />
            </Button>
          ) : null}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <div>
          <label className={labelClass}>סוג רכב</label>
          <VehicleField
            vehicles={vehicles}
            value={line.vehicleId}
            onChange={(vehicleId) => set({ vehicleId })}
          />
        </div>
        <div>
          <label className={labelClass}>תאריך</label>
          <input
            type="date"
            value={line.date || ""}
            onChange={(event) => set({ date: event.target.value })}
            className={formTimeClass}
          />
        </div>
        <div>
          <label className={labelClass}>התייצבות</label>
          <Input value={line.assembly} onChange={(event) => set({ assembly: event.target.value })} />
        </div>
        <div>
          <label className={labelClass}>יעד</label>
          <Input
            value={line.destination}
            onChange={(event) => set({ destination: event.target.value })}
          />
        </div>
        <div>
          <label className={labelClass}>שעת יציאה</label>
          <RideTimeField
            value={line.departureTime}
            otherValue={line.returnTime}
            onChange={(departureTime) => set({ departureTime })}
            triggerClassName={formTimeClass}
          />
        </div>
        <div>
          <label className={labelClass}>שעת חזרה</label>
          <RideTimeField
            value={line.returnTime}
            otherValue={line.departureTime}
            onChange={(returnTime) => set({ returnTime })}
            triggerClassName={formTimeClass}
          />
        </div>
        <div>
          <label className={labelClass}>תחום</label>
          <DomainField
            value={line.domain}
            onChange={(domain) => set({ domain })}
            className={formTimeClass}
          />
        </div>
        <div>
          <label className={labelClass}>הוזמן מ</label>
          <Input
            value={line.invitedFrom}
            onChange={(event) => set({ invitedFrom: event.target.value })}
          />
        </div>
        <div className="col-span-2 md:col-span-4">
          <label className={labelClass}>הערות</label>
          <Input value={line.notes} onChange={(event) => set({ notes: event.target.value })} />
        </div>
      </div>
    </div>
  );
}

function PendingRequestCard({ request, vehicles }) {
  const [lines, setLines] = useState(() => prefillRequestLines(request));
  const [error, setError] = useState("");
  const completeRequest = useCompleteTransportationRequest();
  const cancelRequest = useCancelTransportationRequest();
  const busy = completeRequest.isPending || cancelRequest.isPending;
  const firstError = lines.map(requestLineError).find(Boolean) || "";

  const updateLine = (key, next) =>
    setLines((current) => current.map((line) => (line.key === key ? next : line)));
  const copyLine = (index) =>
    setLines((current) => [
      ...current.slice(0, index + 1),
      copyRequestLine(current[index]),
      ...current.slice(index + 1),
    ]);
  const removeLine = (key) => setLines((current) => current.filter((line) => line.key !== key));
  const addLine = () =>
    setLines((current) => [
      ...current,
      emptyRequestLine(request.outbound?.date || "", request.suggested_vehicle_id || ""),
    ]);

  const handleDone = async () => {
    if (firstError) return;
    setError("");
    try {
      await completeRequest.mutateAsync({
        id: request.id,
        transportations: lines.map(requestLinePayload),
      });
    } catch (err) {
      setError(err.message || "השמירה נכשלה");
    }
  };

  const handleCancel = async () => {
    const name = request.requester_name ? ` של ${request.requester_name}` : "";
    if (!(await confirmAlert(`האם לבטל את הבקשה${name}?\nלא תיווצר הסעה.`))) return;
    setError("");
    try {
      await cancelRequest.mutateAsync({ id: request.id });
    } catch (err) {
      setError(err.message || "הביטול נכשל");
    }
  };

  return (
    <div
      id={`request-card-${request.id}`}
      className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-sm"
    >
      <RequestInfo request={request} />
      <div className="border-t border-border pt-3 space-y-2">
        <p className="text-sm font-semibold">מה הוזמן</p>
        {lines.map((line, index) => (
          <RequestLineEditor
            key={line.key}
            index={index}
            line={line}
            vehicles={vehicles}
            onChange={(next) => updateLine(line.key, next)}
            onCopy={() => copyLine(index)}
            onRemove={() => removeLine(line.key)}
            canRemove={lines.length > 1}
          />
        ))}
        <Button type="button" variant="outline" size="sm" onClick={addLine}>
          <Plus size={14} className="ml-1" />
          הוסף הסעה
        </Button>
      </div>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {firstError ? <p className="text-xs text-muted-foreground ml-auto">{firstError}</p> : null}
        <Button variant="outline" onClick={handleCancel} disabled={busy}>
          {cancelRequest.isPending ? <Loader2 size={14} className="animate-spin ml-1" /> : null}
          בטל בקשה
        </Button>
        <Button onClick={handleDone} disabled={busy || Boolean(firstError)}>
          {completeRequest.isPending ? (
            <Loader2 size={14} className="animate-spin ml-1" />
          ) : (
            <Check size={14} className="ml-1" />
          )}
          סמן כבוצע
        </Button>
      </div>
    </div>
  );
}

function RequestTransportations({ rows }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">לא נוצרו הסעות מהבקשה הזו</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-secondary/60">
          <tr>
            {["תאריך", "סוג רכב", "התייצבות", "יעד", "שעת יציאה", "שעת חזרה", "הוזמן מ"].map(
              (label) => (
                <th key={label} className="px-2 py-2 text-right text-xs font-semibold text-muted-foreground">
                  {label}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-t border-border">
              <td className="px-2 py-1.5 whitespace-nowrap">{formatSummaryDate(row.date)}</td>
              <td className="px-2 py-1.5">{row.vehicle_name}</td>
              <td className="px-2 py-1.5">{row.assembly}</td>
              <td className="px-2 py-1.5">{row.destination}</td>
              <td className="px-2 py-1.5" dir="ltr">{row.departure_time || "ללא"}</td>
              <td className="px-2 py-1.5" dir="ltr">{row.return_time || "ללא"}</td>
              <td className="px-2 py-1.5">{normalizeInvitedFrom(row.invited_from)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Read-only request with the rides that were created from it. */
function RequestDetailsView({ requestId, onReopened }) {
  const { data, isLoading, error } = useTransportationRequest(requestId);
  const reopenRequest = useReopenTransportationRequest();
  const [reopenError, setReopenError] = useState("");

  const handleReopen = async () => {
    setReopenError("");
    try {
      await reopenRequest.mutateAsync({ id: requestId });
      onReopened(requestId);
    } catch (err) {
      setReopenError(err.message || "החזרת הבקשה לממתינות נכשלה");
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-8">
        <Loader2 className="animate-spin text-primary" />
      </div>
    );
  }
  if (error || !data) {
    return <p className="text-sm text-destructive">{error?.message || "הבקשה לא נמצאה"}</p>;
  }
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border p-4">
        <RequestInfo request={data.request} showStatus />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">הסעות שהוזמנו</p>
        <RequestTransportations rows={data.transportations} />
      </div>
      {onReopened && data.request.status === "cancelled" ? (
        <div className="flex flex-col items-end gap-2">
          {reopenError ? <p className="text-sm text-destructive">{reopenError}</p> : null}
          <Button onClick={handleReopen} disabled={reopenRequest.isPending}>
            {reopenRequest.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
            החזר לממתינות
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function RequestDetailsDialog({ requestId, onClose }) {
  return (
    <Dialog open={Boolean(requestId)} onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>פרטי בקשת הסעה</DialogTitle>
        </DialogHeader>
        {requestId ? <RequestDetailsView requestId={requestId} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function AllRequestsTab({ onOpenPending, onOpenDetails }) {
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const deferredSearch = useDeferredValue(search.trim());
  const filters = {
    status: status === "all" ? "" : status,
    search: deferredSearch,
    page,
  };
  const { data, isLoading, isFetching, error } = useTransportationRequests(filters);
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / (data?.pageSize || 50)));

  useEffect(() => setPage(1), [status, deferredSearch]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div>
          <label className={labelClass}>סטטוס</label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-32 h-9 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">הכל</SelectItem>
              <SelectItem value="pending">ממתינה</SelectItem>
              <SelectItem value="done">בוצעה</SelectItem>
              <SelectItem value="cancelled">בוטלה</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex-1 min-w-48">
          <label className={labelClass}>חיפוש</label>
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="שם, טלפון, מטרה או יעד"
          />
        </div>
        {isFetching && !isLoading ? (
          <Loader2 size={16} className="mb-2.5 animate-spin text-muted-foreground" />
        ) : null}
      </div>
      {error ? <p className="text-sm text-destructive">{error.message}</p> : null}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-secondary/60">
            <tr>
              {["תאריך", "מזמין", "מטרה", "נוסעים", "סטטוס"].map((label) => (
                <th key={label} className="px-3 py-2 text-right text-xs font-semibold text-muted-foreground">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-muted-foreground">
                  טוען...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-muted-foreground">
                  אין בקשות
                </td>
              </tr>
            ) : (
              items.map((request) => (
                <tr
                  key={request.id}
                  className="cursor-pointer border-t border-border hover:bg-muted/40"
                  onClick={() =>
                    request.status === "pending"
                      ? onOpenPending(request.id)
                      : onOpenDetails(request.id)
                  }
                >
                  <td className="px-3 py-2 whitespace-nowrap">
                    {formatSummaryDate(request.outbound?.date)}
                  </td>
                  <td className="px-3 py-2">{request.requester_name}</td>
                  <td className="px-3 py-2">{request.purpose}</td>
                  <td className="px-3 py-2">{request.passengers ?? ""}</td>
                  <td className="px-3 py-2">
                    <StatusBadge status={request.status} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {pageCount > 1 ? (
        <div className="flex items-center justify-center gap-2 text-sm">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((value) => value - 1)}
          >
            הקודם
          </Button>
          <span>
            עמוד {page} מתוך {pageCount}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pageCount}
            onClick={() => setPage((value) => value + 1)}
          >
            הבא
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export default function TransportationRequestsDialog({ open, onOpenChange, pendingRequests, vehicles }) {
  const [tab, setTab] = useState("pending");
  const [detailId, setDetailId] = useState("");
  const [scrollToId, setScrollToId] = useState("");

  useEffect(() => {
    if (!open) return;
    setTab(pendingRequests.length > 0 ? "pending" : "all");
    setDetailId("");
    // Pick the starting tab only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (tab !== "pending" || !scrollToId) return;
    const frame = window.requestAnimationFrame(() => {
      const card = document.getElementById(`request-card-${scrollToId}`);
      if (card) {
        card.scrollIntoView({ behavior: "smooth", block: "start" });
        setScrollToId("");
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [tab, scrollToId, pendingRequests]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle>בקשות הסעה</DialogTitle>
        </DialogHeader>
        <Tabs value={tab} onValueChange={setTab} dir="rtl">
          <TabsList>
            <TabsTrigger value="pending">
              ממתינות
              {pendingRequests.length > 0 ? (
                <span className="mr-1.5 rounded-full bg-destructive px-1.5 text-xs text-destructive-foreground">
                  {pendingRequests.length}
                </span>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="all">כל הבקשות</TabsTrigger>
          </TabsList>
          <TabsContent value="pending" forceMount className="space-y-4 data-[state=inactive]:hidden">
            {pendingRequests.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">אין בקשות ממתינות</p>
            ) : (
              pendingRequests.map((request) => (
                <PendingRequestCard
                  key={`${request.id}-${request.updated_date || ""}`}
                  request={request}
                  vehicles={vehicles}
                />
              ))
            )}
          </TabsContent>
          <TabsContent value="all">
            {detailId ? (
              <div className="space-y-3">
                <Button variant="ghost" size="sm" onClick={() => setDetailId("")}>
                  <ArrowRight size={14} className="ml-1" />
                  חזרה לרשימה
                </Button>
                <RequestDetailsView
                  key={detailId}
                  requestId={detailId}
                  onReopened={(id) => {
                    setDetailId("");
                    setScrollToId(id);
                    setTab("pending");
                  }}
                />
              </div>
            ) : null}
            <div className={detailId ? "hidden" : undefined}>
              <AllRequestsTab
                onOpenPending={(id) => {
                  setScrollToId(id);
                  setTab("pending");
                }}
                onOpenDetails={setDetailId}
              />
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
