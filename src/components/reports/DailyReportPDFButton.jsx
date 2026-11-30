import { useState, useRef } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Download, Loader2, Share2 } from "lucide-react";
import {
  ReportContent,
  buildLookupMaps,
  buildReportGroups,
  htmlToPdfBlob,
} from "@/components/reports/dailyReportPdf";
import {
  toGregDate,
  toHebrewDate,
  toHebrewWeekday,
} from "@/lib/scheduleDates";
import {
  usePublishSchedule,
  usePublishedSchedules,
} from "@/queries/publishedScheduleQueries";
import {
  formatDayMonth,
  getScheduleVisibleDate,
  isScheduleVisible,
} from "@/lib/scheduleVisibility";
import { useStudents } from "@/queries/studentQueries";
import { useWorkplaceLogisticsByDate } from "@/queries/workplaceLogisticsQueries";

const PUBLISH_TOAST_MS = 5000;

export default function DailyReportPDFButton({ date, assignments }) {
  const [exporting, setExporting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [showPublishToast, setShowPublishToast] = useState(false);
  const [publishWasScheduled, setPublishWasScheduled] = useState(false);
  const hiddenRef = useRef(null);
  const toastTimerRef = useRef(null);
  const publishSchedule = usePublishSchedule();

  const { data: logisticsList = [] } = useWorkplaceLogisticsByDate(date);

  const { students } = useStudents();

  const { data: published = [] } = usePublishedSchedules();

  const recordForDate = published.find((record) => record.date === date);
  // Public /schedule shows only the latest visible publish (same rule as getPublicSchedule).
  const livePublic = published.find((record) =>
    isScheduleVisible(record.date),
  );
  const isLiveForThisDate = Boolean(
    livePublic && livePublic.date === date,
  );
  const isSavedPending = Boolean(
    recordForDate && !isScheduleVisible(recordForDate.date),
  );
  const visibleOnDate = getScheduleVisibleDate(date);
  const showToast = showPublishToast;
  const showStatus = !showToast && Boolean(recordForDate);

  const { logisticsMap, studentsMap } = buildLookupMaps(
    logisticsList,
    students,
  );

  const gregDate = toGregDate(date);
  const hebrewDate = toHebrewDate(date);
  const hebrewWeekday = toHebrewWeekday(date);
  const reportGroups = buildReportGroups(
    assignments,
    logisticsMap,
    studentsMap,
    date,
  );

  const handleExport = async () => {
    setExporting(true);
    const blob = await htmlToPdfBlob(hiddenRef.current);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `סידור_עבודה_יומי_${date}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
    setExporting(false);
  };

  const handlePublish = async () => {
    setPublishing(true);
    setShowPublishToast(false);
    clearTimeout(toastTimerRef.current);
    try {
      const blob = await htmlToPdfBlob(hiddenRef.current);
      const file = new File([blob], `schedule_${date}.pdf`, {
        type: "application/pdf",
      });
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      await publishSchedule.mutateAsync({
        date,
        file_url,
        snapshot: { reportGroups, gregDate, hebrewDate, hebrewWeekday },
      });
      const scheduled = !isScheduleVisible(date);
      setPublishWasScheduled(scheduled);
      setShowPublishToast(true);
      toastTimerRef.current = setTimeout(
        () => setShowPublishToast(false),
        PUBLISH_TOAST_MS,
      );
    } finally {
      setPublishing(false);
    }
  };

  return (
    <>
      <div className="flex flex-col items-end gap-2">
        <div className="flex gap-2">
          <Button
            onClick={handleExport}
            disabled={exporting || reportGroups.length === 0}
          >
            {exporting ? (
              <Loader2 size={16} className="animate-spin ml-2" />
            ) : (
              <Download size={16} className="ml-2" />
            )}
            {exporting ? "מייצא..." : "סידור עבודה PDF"}
          </Button>
          <Button
            onClick={handlePublish}
            disabled={publishing || reportGroups.length === 0}
            style={{ backgroundColor: "#166534", color: "white" }}
            className="hover:opacity-90"
          >
            {publishing ? (
              <Loader2 size={16} className="animate-spin ml-2" />
            ) : (
              <Share2 size={16} className="ml-2" />
            )}
            {publishing ? "מפרסם..." : "פרסום סידור"}
          </Button>
        </div>
        {showToast && (
          <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg px-3 py-2 text-xs">
            <span className="text-green-700 font-medium">
              {publishWasScheduled
                ? `✓ הסידור נשמר. יוצג לציבור ב-16:00 ב-${formatDayMonth(visibleOnDate)}`
                : "✓ הסידור פורסם בהצלחה!"}
            </span>
          </div>
        )}
        {showStatus && isLiveForThisDate && (
          <div className="flex items-center gap-2 bg-green-50 border border-green-200 rounded-lg px-3 py-2 text-xs">
            <span className="text-green-700 font-medium">
              הסידור של תאריך זה מפורסם לציבור
            </span>
          </div>
        )}
        {showStatus && isSavedPending && (
          <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs">
            <span className="text-amber-800 font-medium">
              הסידור נשמר — יוצג לציבור ב-16:00 ב-{formatDayMonth(visibleOnDate)}
            </span>
          </div>
        )}
      </div>

      <ReportContent
        forwardRef={hiddenRef}
        reportGroups={reportGroups}
        gregDate={gregDate}
        hebrewDate={hebrewDate}
        hebrewWeekday={hebrewWeekday}
        studentsMap={studentsMap}
      />
    </>
  );
}
