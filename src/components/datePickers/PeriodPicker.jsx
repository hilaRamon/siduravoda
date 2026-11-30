const dateInputClass =
  "border border-border rounded-lg px-3 py-2 text-sm bg-card focus:outline-none focus:ring-2 focus:ring-primary/30 h-9";

export default function PeriodPicker({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
}) {
  return (
    <>
      <div>
        <label className="text-xs text-muted-foreground block mb-1">תאריך התחלה</label>
        <input
          type="date"
          value={startDate}
          onChange={(event) => onStartDateChange(event.target.value)}
          className={dateInputClass}
        />
      </div>
      <div>
        <label className="text-xs text-muted-foreground block mb-1">תאריך סוף</label>
        <input
          type="date"
          value={endDate}
          onChange={(event) => onEndDateChange(event.target.value)}
          className={dateInputClass}
        />
      </div>
    </>
  );
}
