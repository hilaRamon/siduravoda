import { useMemo } from "react";
import { ChevronsUpDown } from "lucide-react";
import { SearchableSelect } from "@/components/ui/searchable-select";

export const formTimeClass =
  "w-full h-9 border border-border rounded-lg px-3 py-2 text-sm bg-card focus:outline-none focus:ring-2 focus:ring-primary/30";

export const DOMAIN_OPTIONS = ["עבודה", 'סופ"ש', "חברתי", "מחזורי"];

export function DomainField({ value, onChange, className, disabled = false }) {
  return (
    <select
      value={value || ""}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={className}
    >
      <option value="" />
      {DOMAIN_OPTIONS.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

function rideTimeChoices(current) {
  const choices = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += 5) {
    const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
    const minute = String(minutes % 60).padStart(2, "0");
    choices.push(`${hour}:${minute}`);
  }
  if (current && !choices.includes(current)) choices.push(current);
  choices.sort();
  return choices;
}

export function RideTimeField({ value, otherValue, onChange, triggerClassName, disabled = false }) {
  const choices = useMemo(() => rideTimeChoices(value || ""), [value]);
  const missing = value == null || value === "";
  const otherMissing = otherValue == null || otherValue === "";
  return (
    <SearchableSelect
      disabled={disabled}
      items={choices}
      value={missing ? null : value}
      onValueChange={(next) => onChange(next ?? null)}
      getValue={(item) => item}
      getLabel={(item) => item}
      getSearchText={(item) => item}
      extraItem={
        otherMissing
          ? undefined
          : { value: null, label: "ללא", className: "text-sm text-foreground" }
      }
      placeholder="בחר שעה"
      searchPlaceholder="חיפוש שעה..."
      emptyText="אין שעה"
      dir="ltr"
      contentClassName="min-w-32"
      trigger={({ selectedLabel, placeholder }) => (
        <button
          type="button"
          dir="ltr"
          className={`group flex items-center justify-between gap-1 ${triggerClassName}`}
        >
          <span className={`truncate ${selectedLabel ? "" : "text-muted-foreground"}`}>
            {selectedLabel || placeholder}
          </span>
          <ChevronsUpDown
            size={14}
            className="shrink-0 opacity-0 group-hover:opacity-50 group-focus:opacity-50 group-data-[state=open]:opacity-50"
          />
        </button>
      )}
    />
  );
}

export function VehicleField({ vehicles, value, onChange }) {
  return (
    <SearchableSelect
      items={vehicles}
      value={value}
      onValueChange={(id) => onChange(id || "")}
      getValue={(vehicle) => vehicle.id}
      getSearchText={(vehicle) => vehicle.name || ""}
      getLabel={(vehicle) => vehicle.name || ""}
      placeholder="בחר רכב הסעה"
      searchPlaceholder="חיפוש רכב..."
      emptyText="אין רכבי הסעה"
    />
  );
}

export function formatSummaryDate(value) {
  if (!value) return "";
  const [year, month, day] = String(value).split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}
