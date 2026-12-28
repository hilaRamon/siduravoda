import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { domToBlob } from "modern-screenshot";
import { Camera, Check, Eye, FileSpreadsheet, Inbox, Loader2, Plus, Trash2, UserPlus } from "lucide-react";
import { confirmAlert } from "@/components/AppAlert";
import { DailyDateNav, MONTHS, MonthPicker, PeriodPicker, monthDateRange } from "@/components/datePickers";
import {
  needsTransportationAmountConfirm,
  transportationAmountMessage,
  transportationUseCount,
} from "@/lib/transportationUse";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useVehicles } from "@/queries/vehicleQueries";
import { useWorkplaceLogisticsByDate } from "@/queries/workplaceLogisticsQueries";
import {
  transportationSummaryKeys,
  useCreateTransportationSummary,
  useDeleteTransportationSummary,
  useTransportationSummaries,
  useTransportationSummariesInRange,
  useUpdateTransportationSummary,
} from "@/queries/transportationSummaryQueries";
import { defaultExitTime, defaultReturnTime } from "@/lib/scheduleTimes";
import { DEFAULT_INVITED_FROM, normalizeInvitedFrom } from "@/lib/invitedFrom";
import { downloadTransportationSummaryWorkbook } from "@/lib/transportationSummaryExport";
import { useQueryClient } from "@tanstack/react-query";
import { transportationRequestApi } from "@/api/transportationRequestApi";
import DeleteLinkedTransportationDialog from "@/components/reports/DeleteLinkedTransportationDialog";
import {
  transportationRequestKeys,
  usePendingTransportationRequests,
} from "@/queries/transportationRequestQueries";
import {
  DomainField,
  RideTimeField,
  VehicleField,
  formTimeClass,
  formatSummaryDate,
} from "@/components/reports/transportationFields";
import TransportationRequestsDialog, {
  RequestDetailsDialog,
} from "@/components/reports/TransportationRequestsDialog";

const cellClass =
  "w-full h-8 appearance-none rounded-md border border-transparent bg-transparent px-2 text-sm transition-colors hover:bg-muted/40 focus:border-border focus:bg-muted focus:outline-none hover:focus:border-border hover:focus:bg-muted data-[state=open]:border-border data-[state=open]:bg-muted hover:data-[state=open]:border-border hover:data-[state=open]:bg-muted";

const DATE_PARAM = /^\d{4}-\d{2}-\d{2}$/;

function initialSummaryDate(searchParams) {
  const value = searchParams.get("date") || "";
  return DATE_PARAM.test(value) ? value : format(new Date(), "yyyy-MM-dd");
}

function EditableCell({ saving, children }) {
  return (
    <div className="flex items-center gap-1" aria-busy={saving || undefined}>
      <div className={`min-w-0 flex-1 ${saving ? "pointer-events-none" : ""}`}>{children}</div>
      <span className="flex w-3.5 shrink-0 items-center justify-center">
        {saving ? (
          <Loader2 size={14} className="animate-spin text-primary" aria-hidden="true" />
        ) : null}
      </span>
    </div>
  );
}

const headerClass = "px-3 py-3 text-right font-semibold text-muted-foreground text-xs";
const SUMMARY_HEADERS = ["סוג רכב", "התייצבות", "יעד", "שעת יציאה", "שעת חזרה", "תחום", "הערות"];

function deleteConfirmMessage(row) {
  const timeLabel = (value) => (value ? value : "ללא");
  const lines = [
    "האם למחוק הסעה זו?",
    "",
    `תאריך: ${formatSummaryDate(row.date)}`,
    `סוג רכב: ${row.vehicle_name || ""}`,
    `התייצבות: ${row.assembly || ""}`,
    `יעד: ${row.destination || ""}`,
    `שעת יציאה: ${timeLabel(row.departure_time)}`,
    `שעת חזרה: ${timeLabel(row.return_time)}`,
    `תחום: ${row.domain || ""}`,
    `הערות: ${row.notes || ""}`,
  ];
  const invitedFrom = normalizeInvitedFrom(row.invited_from);
  if (invitedFrom) lines.push(`הוזמן מ: ${invitedFrom}`);
  return lines.join("\n");
}

function summaryCopyTitle(mode, date, month, year, periodStart, periodEnd) {
  if (mode === "day") {
    return new Date(`${date}T12:00:00`).toLocaleDateString("he-IL", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }
  if (mode === "month") {
    const label = MONTHS.find((item) => item.value === month)?.label || "";
    return `${label} ${year}`.trim();
  }
  return `${formatSummaryDate(periodStart)} – ${formatSummaryDate(periodEnd)}`;
}

function defaultFormDate(mode, date, rangeStart, rangeEnd) {
  const today = format(new Date(), "yyyy-MM-dd");
  if (mode === "day") return date;
  if (rangeStart && rangeEnd && today >= rangeStart && today <= rangeEnd) return today;
  return rangeStart || today;
}

function SummaryRideRow({
  row,
  saveCell,
  cellSaving,
  showInvitedFrom,
  showOtherIcon,
  showRequestIcon,
  showDate,
  onDelete,
  onViewRequest,
  deleting,
}) {
  return (
    <tr className="border-t border-border">
      {showDate ? (
        <td className="px-3 py-2 whitespace-nowrap">{formatSummaryDate(row.date)}</td>
      ) : null}
      <td className="px-3 py-2 font-medium">{row.vehicle_name}</td>
      <td className="px-3 py-2">
        <EditableCell saving={cellSaving(row, "assembly")}>
          <input
            defaultValue={row.assembly || ""}
            disabled={cellSaving(row, "assembly")}
            onBlur={(event) => {
              if (event.target.value !== (row.assembly || "")) {
                saveCell(row, "assembly", { assembly: event.target.value });
              }
            }}
            className={cellClass}
          />
        </EditableCell>
      </td>
      <td className="px-3 py-2">
        <EditableCell saving={cellSaving(row, "destination")}>
          <input
            defaultValue={row.destination || ""}
            disabled={cellSaving(row, "destination")}
            onBlur={(event) => {
              if (event.target.value !== (row.destination || "")) {
                saveCell(row, "destination", { destination: event.target.value });
              }
            }}
            className={cellClass}
          />
        </EditableCell>
      </td>
      <td className="px-3 py-2">
        <EditableCell saving={cellSaving(row, "departure_time")}>
          <RideTimeField
            value={row.departure_time}
            otherValue={row.return_time}
            disabled={cellSaving(row, "departure_time")}
            onChange={(next) => {
              if (next !== (row.departure_time || null)) {
                saveCell(row, "departure_time", { departure_time: next });
              }
            }}
            triggerClassName={cellClass}
          />
        </EditableCell>
      </td>
      <td className="px-3 py-2">
        <EditableCell saving={cellSaving(row, "return_time")}>
          <RideTimeField
            value={row.return_time}
            otherValue={row.departure_time}
            disabled={cellSaving(row, "return_time")}
            onChange={(next) => {
              if (next !== (row.return_time || null)) {
                saveCell(row, "return_time", { return_time: next });
              }
            }}
            triggerClassName={cellClass}
          />
        </EditableCell>
      </td>
      <td className="px-3 py-2">
        <EditableCell saving={cellSaving(row, "domain")}>
          <DomainField
            value={row.domain}
            disabled={cellSaving(row, "domain")}
            onChange={(next) => {
              if (next !== (row.domain || "")) {
                saveCell(row, "domain", { domain: next });
              }
            }}
            className={cellClass}
          />
        </EditableCell>
      </td>
      <td className="px-3 py-2">
        <EditableCell saving={cellSaving(row, "notes")}>
          <input
            defaultValue={row.notes || ""}
            disabled={cellSaving(row, "notes")}
            onBlur={(event) => {
              if (event.target.value !== (row.notes || "")) {
                saveCell(row, "notes", { notes: event.target.value });
              }
            }}
            className={cellClass}
          />
        </EditableCell>
      </td>
      {showInvitedFrom ? (
        <td className="px-3 py-2">
          <EditableCell saving={cellSaving(row, "invited_from")}>
            <input
              defaultValue={row.invited_from || ""}
              disabled={cellSaving(row, "invited_from")}
              aria-label="הוזמן מ"
              onBlur={(event) => {
                const next = normalizeInvitedFrom(event.target.value);
                if (next !== (row.invited_from || "")) {
                  saveCell(row, "invited_from", { invited_from: next });
                }
              }}
              className={cellClass}
            />
          </EditableCell>
        </td>
      ) : null}
      {showRequestIcon ? (
        <td className="w-8 px-1 py-2 text-center" data-screenshot-hide>
          {row.request_id ? (
            <ViewRequestControl onView={() => onViewRequest(row.request_id)} />
          ) : null}
        </td>
      ) : null}
      {showOtherIcon ? (
        <td className="w-8 px-1 py-2 text-center" data-screenshot-hide>
          <OtherInviterControl
            row={row}
            saving={cellSaving(row, "invited_from")}
            onSave={(name) => saveCell(row, "invited_from", { invited_from: name })}
          />
        </td>
      ) : null}
      <td className="w-8 px-1 py-2 text-center" data-screenshot-hide>
        <DeleteRideControl deleting={deleting} onDelete={() => onDelete(row)} />
      </td>
    </tr>
  );
}

const COPY_IMAGE_ERROR = "לא ניתן להעתיק את התמונה";

function includeInTableImage(node) {
  return !(node instanceof Element && node.hasAttribute("data-screenshot-hide"));
}

function tableImageBlob(element) {
  return domToBlob(element, {
    scale: 2,
    backgroundColor: "#ffffff",
    type: "image/png",
    filter: includeInTableImage,
  }).then((blob) => {
    if (!blob) throw new Error(COPY_IMAGE_ERROR);
    return blob;
  });
}

const COPY_SUCCESS = "הטבלה הועתקה בהצלחה";

function SummaryTable({ rows, isLoading, emptyText, showInvitedFrom, showOtherIcon, showDate, showCopyButton = false, copyTitle = "", saveCell, cellSaving, resetKey, resetRowId, onDelete, onViewRequest, deletingId }) {
  const captureRef = useRef(null);
  const resetTimer = useRef(0);
  const [copyState, setCopyState] = useState("idle");
  const [copyError, setCopyError] = useState("");
  const showRequestIcon = rows.some((row) => row.request_id);
  const columnCount =
    SUMMARY_HEADERS.length +
    (showDate ? 1 : 0) +
    (showInvitedFrom || showOtherIcon ? 1 : 0) +
    (showRequestIcon ? 1 : 0) +
    1;
  const canCopy = showCopyButton && !isLoading && rows.length > 0;

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const handleCopyImage = () => {
    const element = captureRef.current;
    if (!element || copyState === "copying") return;
    window.clearTimeout(resetTimer.current);
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
      setCopyState("error");
      setCopyError(COPY_IMAGE_ERROR);
      return;
    }
    setCopyState("copying");
    setCopyError("");
    window.focus();
    const blobPromise = tableImageBlob(element);
    let writePromise;
    try {
      writePromise = navigator.clipboard.write([
        new ClipboardItem({ "image/png": blobPromise }),
      ]);
    } catch {
      setCopyState("error");
      setCopyError(COPY_IMAGE_ERROR);
      return;
    }
    writePromise
      .then(() => {
        setCopyState("copied");
        window.clearTimeout(resetTimer.current);
        resetTimer.current = window.setTimeout(() => setCopyState("idle"), 4000);
      })
      .catch(() => {
        setCopyState("error");
        setCopyError(COPY_IMAGE_ERROR);
      });
  };

  return (
    <div className="space-y-1">
      {canCopy ? (
        <div className="flex items-center justify-end gap-2">
          {copyState === "copied" ? (
            <p
              role="status"
              className="rounded-md border bg-background px-2.5 py-1 text-xs text-foreground shadow-md"
            >
              {COPY_SUCCESS}
            </p>
          ) : null}
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="העתק תמונת טבלה"
                disabled={copyState === "copying"}
                onClick={handleCopyImage}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                {copyState === "copying" ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : copyState === "copied" ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Camera size={14} aria-hidden="true" />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent>העתק תמונת טבלה</TooltipContent>
          </Tooltip>
        </div>
      ) : null}
      <div ref={captureRef} dir="rtl" className={copyTitle ? "space-y-2" : undefined}>
      {copyTitle ? <h2 className="text-sm font-semibold">{copyTitle}</h2> : null}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-sm">
      <table className="w-full text-sm">
        <thead className="bg-secondary/60 border-b border-border">
          <tr>
            {showDate ? <th className={headerClass}>תאריך</th> : null}
            {SUMMARY_HEADERS.map((label) => (
              <th key={label} className={headerClass}>{label}</th>
            ))}
            {showInvitedFrom ? <th className={headerClass}>הוזמן מ</th> : null}
            {showRequestIcon ? <th className="w-8 p-0" data-screenshot-hide /> : null}
            {showOtherIcon ? <th className="w-8 p-0" data-screenshot-hide /> : null}
            <th className="w-8 p-0" data-screenshot-hide />
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            <tr>
              <td colSpan={columnCount} className="text-center py-10 text-muted-foreground">
                טוען...
              </td>
            </tr>
          ) : rows.length === 0 && emptyText ? (
            <tr>
              <td colSpan={columnCount} className="text-center py-10 text-muted-foreground">
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <SummaryRideRow
                key={`${row.id}-${row.destination || ""}-${row.departure_time || ""}-${resetRowId === row.id ? resetKey : 0}`}
                row={row}
                saveCell={saveCell}
                cellSaving={cellSaving}
                showInvitedFrom={showInvitedFrom}
                showOtherIcon={showOtherIcon}
                showRequestIcon={showRequestIcon}
                showDate={showDate}
                onDelete={onDelete}
                onViewRequest={onViewRequest}
                deleting={deletingId === row.id}
              />
            ))
          )}
        </tbody>
      </table>
      </div>
      </div>
      {copyError ? <p className="text-sm text-destructive">{copyError}</p> : null}
    </div>
  );
}

function emptyAddForm(date) {
  return {
    date,
    vehicleId: "",
    assembly: "טצ",
    destination: "",
    departureTime: defaultExitTime(date),
    returnTime: defaultReturnTime(date),
    domain: "עבודה",
    notes: "",
    invitedFrom: DEFAULT_INVITED_FROM,
  };
}

function DeleteRideControl({ deleting, onDelete }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label="מחיקת הסעה"
          disabled={deleting}
          onClick={onDelete}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
        >
          {deleting ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Trash2 size={14} aria-hidden="true" />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent>מחיקת הסעה</TooltipContent>
    </Tooltip>
  );
}

function ViewRequestControl({ onView }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label="צפייה בבקשה"
          onClick={onView}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <Eye size={14} aria-hidden="true" />
        </button>
      </TooltipTrigger>
      <TooltipContent>צפייה בבקשה</TooltipContent>
    </Tooltip>
  );
}

function OtherInviterControl({ row, saving, onSave }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(DEFAULT_INVITED_FROM);
  const committed = useRef(false);

  const commit = () => {
    if (committed.current) return;
    committed.current = true;
    setOpen(false);
    const next = normalizeInvitedFrom(draft);
    if (next !== (row.invited_from || "")) onSave(next);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          committed.current = false;
          setDraft(row.invited_from || DEFAULT_INVITED_FROM);
          setOpen(true);
          return;
        }
        commit();
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              data-inviter-trigger
              aria-label="הסעה מקבלן אחר"
              disabled={saving}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              {saving ? (
                <Loader2 size={14} className="animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus size={14} aria-hidden="true" />
              )}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>הסעה מקבלן אחר</TooltipContent>
      </Tooltip>
      <PopoverContent className="w-52 p-3" align="end" dir="rtl">
        <p className="text-xs font-medium text-muted-foreground mb-1">הוזמן מ</p>
        <input
          autoFocus
          value={draft}
          disabled={saving}
          aria-label="הוזמן מ"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => {
            const nextFocus = event.relatedTarget;
            if (nextFocus instanceof Element && nextFocus.closest("[data-inviter-trigger]")) return;
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          className={formTimeClass}
        />
      </PopoverContent>
    </Popover>
  );
}

export default function TransportationSummary() {
  const [searchParams] = useSearchParams();
  const openedOn = initialSummaryDate(searchParams);
  const [mode, setMode] = useState("day");
  const [date, setDate] = useState(openedOn);
  const [month, setMonth] = useState(format(new Date(), "MM"));
  const [year, setYear] = useState(format(new Date(), "yyyy"));
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState(() => emptyAddForm(openedOn));
  const [error, setError] = useState("");
  const [savingCell, setSavingCell] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [resetRowId, setResetRowId] = useState("");
  const [exporting, setExporting] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [linkedDeletion, setLinkedDeletion] = useState(null);
  const queryClient = useQueryClient();
  const [requestsOpen, setRequestsOpen] = useState(false);
  const [viewRequestId, setViewRequestId] = useState("");
  const { data: pendingRequests = [] } = usePendingTransportationRequests();

  const monthRange = monthDateRange(year, month);
  const rangeStart = mode === "month" ? monthRange.startDate : periodStart;
  const rangeEnd = mode === "month" ? monthRange.endDate : periodEnd;
  const periodReady = Boolean(periodStart && periodEnd && periodStart <= periodEnd);
  const periodIncomplete = mode === "period" && (!periodStart || !periodEnd);
  const periodInvalid = mode === "period" && Boolean(periodStart && periodEnd && periodStart > periodEnd);
  const showRange = mode === "month" || periodReady;

  const dayQuery = useTransportationSummaries(mode === "day" ? date : "");
  const rangeQuery = useTransportationSummariesInRange(
    showRange ? rangeStart : "",
    showRange ? rangeEnd : "",
  );
  const rows = mode === "day" ? dayQuery.data ?? [] : rangeQuery.data ?? [];
  const isLoading = mode === "day" ? dayQuery.isLoading : showRange ? rangeQuery.isLoading : false;
  const listQueryKey =
    mode === "day"
      ? transportationSummaryKeys.byDate(date)
      : transportationSummaryKeys.byRange(rangeStart, rangeEnd);
  const formDate = addOpen ? addForm.date : "";
  const formSummaryQuery = useTransportationSummaries(formDate);
  const formLogisticsQuery = useWorkplaceLogisticsByDate(formDate);
  const formSummaries = formSummaryQuery.data ?? [];
  const formLogistics = formLogisticsQuery.data ?? [];
  const formDateLoading =
    addOpen && (formSummaryQuery.isLoading || formLogisticsQuery.isLoading);
  const { data: vehicles = [] } = useVehicles();
  const createSummary = useCreateTransportationSummary();
  const updateSummary = useUpdateTransportationSummary();
  const deleteSummary = useDeleteTransportationSummary();

  const transportationVehicles = useMemo(
    () => vehicles.filter((vehicle) => vehicle.is_transportation === true),
    [vehicles],
  );
  const usualRows = rows.filter((row) => !normalizeInvitedFrom(row.invited_from));
  const otherRows = rows.filter((row) => normalizeInvitedFrom(row.invited_from));
  const hasRows = usualRows.length > 0 || otherRows.length > 0;

  const handleExportXlsx = () => {
    setExporting(true);
    try {
      const fileKey = mode === "day" ? date : `${rangeStart}_${rangeEnd}`;
      downloadTransportationSummaryWorkbook(rows, `סיכום_הסעות_${fileKey}.xlsx`, {
        includeDate: mode !== "day",
      });
    } finally {
      setExporting(false);
    }
  };

  const saveCell = async (row, field, patch) => {
    const key = `${row.id}:${field}`;
    setSavingCell(key);
    setError("");
    try {
      await updateSummary.mutateAsync({
        id: row.id,
        data: patch,
        date: row.date,
        queryKey: listQueryKey,
      });
    } catch (err) {
      setError(err.message || "השמירה נכשלה");
      setResetRowId(row.id);
      setResetKey((value) => value + 1);
    } finally {
      setSavingCell((current) => (current === key ? "" : current));
    }
  };

  const cellSaving = (row, field) => savingCell === `${row.id}:${field}`;

  const refreshDeletion = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: transportationSummaryKeys.all }),
      queryClient.invalidateQueries({ queryKey: transportationRequestKeys.all }),
    ]);

  const handleDelete = async (row) => {
    let requestAction;
    if (row.request_id) {
      setError("");
      setDeletingId(row.id);
      try {
        let linked = null;
        try {
          linked = await transportationRequestApi.get(row.request_id);
        } catch (err) {
          if (err.status !== 404) throw err;
        }
        if (linked) {
          if (!linked.transportations.some((item) => item.id === row.id)) {
            await refreshDeletion();
            setError("ההסעות של הבקשה השתנו. יש לנסות למחוק שוב.");
            return;
          }
          requestAction = await new Promise((resolve) => {
            setLinkedDeletion({
              count: linked.transportations.length,
              message: deleteConfirmMessage(row),
              resolve,
            });
          });
          if (!requestAction) return;
        } else if (!(await confirmAlert(deleteConfirmMessage(row)))) {
          return;
        }
      } catch (err) {
        setError(err.message || "המחיקה נכשלה");
        return;
      } finally {
        setDeletingId((current) => (current === row.id ? "" : current));
      }
    } else if (!(await confirmAlert(deleteConfirmMessage(row)))) {
      return;
    }

    setDeletingId(row.id);
    setError("");
    try {
      await deleteSummary.mutateAsync({
        id: row.id,
        queryKey: listQueryKey,
        requestAction,
      });
    } catch (err) {
      setError(err.message || "המחיקה נכשלה");
      if (row.request_id) await refreshDeletion();
    } finally {
      setDeletingId((current) => (current === row.id ? "" : current));
    }
  };

  const openAdd = () => {
    setAddForm(emptyAddForm(defaultFormDate(mode, date, rangeStart, rangeEnd)));
    setError("");
    setAddOpen(true);
  };

  const changeFormDate = (nextDate) => {
    setAddForm((form) => {
      const previousExit = defaultExitTime(form.date);
      const previousReturn = defaultReturnTime(form.date);
      return {
        ...form,
        date: nextDate,
        departureTime:
          form.departureTime === previousExit ? defaultExitTime(nextDate) : form.departureTime,
        returnTime:
          form.returnTime === previousReturn ? defaultReturnTime(nextDate) : form.returnTime,
      };
    });
  };

  const handleAdd = async () => {
    setError("");
    if (!addForm.date) {
      setError("יש לבחור תאריך");
      return;
    }
    if (!addForm.vehicleId) {
      setError("יש לבחור רכב");
      return;
    }
    if (!addForm.departureTime && !addForm.returnTime) {
      setError("יש לבחור שעת יציאה או שעת חזרה");
      return;
    }
    if (formDateLoading) return;
    const vehicle = transportationVehicles.find((item) => item.id === addForm.vehicleId);
    const countBefore = transportationUseCount({
      vehicleId: addForm.vehicleId,
      logisticsRows: formLogistics,
      summaryRows: formSummaries,
    });
    if (vehicle && needsTransportationAmountConfirm(vehicle, countBefore)) {
      const confirmed = await confirmAlert(
        transportationAmountMessage(vehicle, countBefore),
      );
      if (!confirmed) return;
    }
    const savedDate = addForm.date;
    try {
      await createSummary.mutateAsync({
        date: savedDate,
        vehicle_id: addForm.vehicleId,
        assembly: addForm.assembly,
        destination: addForm.destination,
        departure_time: addForm.departureTime || null,
        return_time: addForm.returnTime || null,
        domain: addForm.domain,
        notes: addForm.notes,
        invited_from: addForm.invitedFrom,
      });
      if (mode === "day") setDate(savedDate);
      setAddOpen(false);
      setAddForm(emptyAddForm(savedDate));
    } catch (err) {
      setError(err.message || "ההוספה נכשלה");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="text-xs text-muted-foreground block mb-1">תצוגה</label>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger className="w-28 h-9 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="day">יומי</SelectItem>
                <SelectItem value="month">חודשי</SelectItem>
                <SelectItem value="period">תקופה</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {mode === "day" ? (
            <div className="[&>*]:mb-0">
              <DailyDateNav date={date} onDateChange={setDate} />
            </div>
          ) : null}
          {mode === "month" ? (
            <MonthPicker
              month={month}
              year={year}
              onMonthChange={setMonth}
              onYearChange={setYear}
            />
          ) : null}
          {mode === "period" ? (
            <PeriodPicker
              startDate={periodStart}
              endDate={periodEnd}
              onStartDateChange={setPeriodStart}
              onEndDateChange={setPeriodEnd}
            />
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setRequestsOpen(true)}
            className="border-primary/25 bg-[hsl(231_70%_93%)] text-[hsl(231_60%_40%)] hover:bg-[hsl(231_70%_89%)] hover:text-[hsl(231_60%_35%)]"
          >
            <Inbox size={16} className="ml-2" />
            בקשות הסעה
            {pendingRequests.length > 0 ? (
              <span className="mr-2 rounded-full bg-destructive px-2 py-0.5 text-xs font-semibold text-destructive-foreground">
                {pendingRequests.length} חדשות
              </span>
            ) : null}
          </Button>
          {hasRows ? (
            <Button
              onClick={handleExportXlsx}
              disabled={exporting}
              size="sm"
              style={{ backgroundColor: "#166534", color: "white" }}
              className="hover:opacity-90"
            >
              {exporting ? (
                <Loader2 size={14} className="animate-spin ml-1" />
              ) : (
                <FileSpreadsheet size={14} className="ml-1" />
              )}
              הורד Excel
            </Button>
          ) : null}
          <Button onClick={openAdd}>
            <Plus size={16} className="ml-2" />
            הוסף הסעה
          </Button>
        </div>
      </div>

      <TransportationRequestsDialog
        open={requestsOpen}
        onOpenChange={setRequestsOpen}
        pendingRequests={pendingRequests}
        vehicles={transportationVehicles}
      />
      <RequestDetailsDialog
        requestId={viewRequestId}
        onClose={() => setViewRequestId("")}
      />

      <DeleteLinkedTransportationDialog
        deletion={linkedDeletion}
        onChoose={(action) => {
          linkedDeletion?.resolve(action);
          setLinkedDeletion(null);
        }}
      />

      {!addOpen && error ? <p className="text-sm text-destructive">{error}</p> : null}

      <Dialog
        open={addOpen}
        onOpenChange={(open) => {
          setAddOpen(open);
          if (!open) setError("");
        }}
      >
        <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle>הוספת הסעה</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 mt-2">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">תאריך</label>
              <input
                type="date"
                value={addForm.date || ""}
                onChange={(event) => changeFormDate(event.target.value)}
                className="w-full border border-border rounded-lg px-3 py-2 text-sm bg-card focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">סוג רכב</label>
              <VehicleField
                vehicles={transportationVehicles}
                value={addForm.vehicleId}
                onChange={(vehicleId) => setAddForm((form) => ({ ...form, vehicleId }))}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">התייצבות</label>
              <Input
                value={addForm.assembly}
                onChange={(event) =>
                  setAddForm((form) => ({ ...form, assembly: event.target.value }))
                }
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">יעד</label>
              <Input
                value={addForm.destination}
                onChange={(event) =>
                  setAddForm((form) => ({ ...form, destination: event.target.value }))
                }
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">שעת יציאה</label>
              <RideTimeField
                value={addForm.departureTime}
                otherValue={addForm.returnTime}
                onChange={(next) =>
                  setAddForm((form) => ({ ...form, departureTime: next }))
                }
                triggerClassName={formTimeClass}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">שעת חזרה</label>
              <RideTimeField
                value={addForm.returnTime}
                otherValue={addForm.departureTime}
                onChange={(next) =>
                  setAddForm((form) => ({ ...form, returnTime: next }))
                }
                triggerClassName={formTimeClass}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">תחום</label>
              <DomainField
                value={addForm.domain}
                onChange={(domain) => setAddForm((form) => ({ ...form, domain }))}
                className={formTimeClass}
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">הערות</label>
              <Input
                value={addForm.notes}
                onChange={(event) =>
                  setAddForm((form) => ({ ...form, notes: event.target.value }))
                }
              />
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">הוזמן מ</label>
              <Input
                value={addForm.invitedFrom}
                onChange={(event) =>
                  setAddForm((form) => ({ ...form, invitedFrom: event.target.value }))
                }
              />
            </div>
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <div className="flex gap-2 justify-end pt-1">
              <Button variant="outline" onClick={() => setAddOpen(false)}>
                ביטול
              </Button>
              <Button onClick={handleAdd} disabled={createSummary.isPending || formDateLoading}>
                <Plus size={14} className="ml-2" />
                הוסף
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {periodIncomplete ? (
        <p className="text-sm text-muted-foreground">בחר תאריך התחלה וסוף להצגת הדוח</p>
      ) : null}
      {periodInvalid ? (
        <p className="text-sm text-muted-foreground">
          תאריך ההתחלה חייב להיות לפני תאריך הסיום או שווה לו
        </p>
      ) : null}

      {mode !== "period" || periodReady ? (
        <TooltipProvider delayDuration={300}>
          <SummaryTable
            rows={usualRows}
            isLoading={isLoading}
            emptyText={
              otherRows.length === 0
                ? mode === "month"
                  ? "אין הסעות לחודש זה"
                  : mode === "period"
                    ? "אין הסעות לתקופה זו"
                    : "אין הסעות ליום זה"
                : ""
            }
            showDate={mode !== "day"}
            showOtherIcon
            showCopyButton
            copyTitle={summaryCopyTitle(mode, date, month, year, periodStart, periodEnd)}
            saveCell={saveCell}
            cellSaving={cellSaving}
            resetKey={resetKey}
            resetRowId={resetRowId}
            onDelete={handleDelete}
            onViewRequest={setViewRequestId}
            deletingId={deletingId}
          />
          {otherRows.length > 0 ? (
            <div className="space-y-2">
              <h2 className="text-sm font-semibold">הסעות מקבלנים אחרים</h2>
              <SummaryTable
                rows={otherRows}
                showDate={mode !== "day"}
                showInvitedFrom
                saveCell={saveCell}
                cellSaving={cellSaving}
                resetKey={resetKey}
                resetRowId={resetRowId}
                onDelete={handleDelete}
                onViewRequest={setViewRequestId}
                deletingId={deletingId}
              />
            </div>
          ) : null}
        </TooltipProvider>
      ) : null}
    </div>
  );
}
