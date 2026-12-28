import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { assignmentApi } from '@/api/assignmentApi';
import { studentApi } from '@/api/studentApi';
import { vehicleApi } from '@/api/vehicleApi';
import { Button } from '@/components/ui/button';
import { Loader2, Database, Archive } from 'lucide-react';
import * as XLSX from 'xlsx';
import { format } from 'date-fns';
import JSZip from 'jszip';
import { mapAssignmentExportRow, normalizeAppSettings } from '@/lib/pricing';
import { markWorkbookRtl } from '@/lib/excel';
import { mapSummaryExportRow } from '@/lib/transportationSummaryExport';
import { farmApi } from '@/api/farmApi';
import { workplaceApi } from '@/api/workplaceApi';
import { workplaceLogisticsApi } from '@/api/workplaceLogisticsApi';
import { transportationSummaryApi } from '@/api/transportationSummaryApi';
import { transportationRequestApi } from '@/api/transportationRequestApi';
import { mapRequestExportRow } from '@/lib/transportationRequestExport';

function mapLogisticsExportRow(row) {
  return {
    תאריך: row.date || '',
    'מזהה מקום עבודה': row.workplace_id || '',
    'מקום עבודה': row.workplace?.name || '',
    'עבודת קבלנות': row.is_piecework ? 'כן' : 'לא',
    'שם יחידה': row.units_name || '',
    'כמות יחידות': row.units ?? '',
    'תעריף ליחידה': row.rate ?? '',
    'שעת יציאה': row.exit_time || '',
    הערות: row.notes || '',
  };
}

function downloadWorkbook(wb, filename) {
  markWorkbookRtl(wb);
  XLSX.writeFile(wb, filename);
}

function workplaceExportRows(workplaces, farms) {
  const farmById = Object.fromEntries((farms || []).map((farm) => [farm.id, farm]));
  return workplaces.map((workplace) => {
    const farm = farmById[workplace.farm_id] || {};
    return {
      'שם מקום העבודה': workplace.name || '',
      'שם משק': farm.name || '',
      'כתובת': farm.address || '',
      'ח.פ': farm.company_id || '',
      'איש קשר': workplace.contact_person || '',
      'טלפון איש קשר': workplace.contact_phone || '',
      'טלפון הנה"ח': farm.accounting_phone || '',
      'מייל הנה"ח': farm.accounting_email || '',
      'הערות': workplace.notes || '',
    };
  });
}

function workbookToBuffer(wb) {
  markWorkbookRtl(wb);
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
}

async function buildAllWorkbooks() {
  const [students, workplaces, farms, vehicles, assignments, logistics, summaries, requests, settingsList] = await Promise.all([
    studentApi.list({ sort: 'full_name', limit: 1000 }),
    workplaceApi.list({ sort: 'name', limit: 1000 }),
    farmApi.list({ sort: 'name', limit: 1000 }),
    vehicleApi.list({ sort: 'name', limit: 1000 }),
    assignmentApi.list({ sort: 'date', limit: 10000 }),
    workplaceLogisticsApi.list(),
    transportationSummaryApi.list(),
    transportationRequestApi.list({ all: true }).then((result) => result.items),
    base44.entities.AppSettings.list(),
  ]);
  const appSettings = normalizeAppSettings(settingsList[0]);

  const today = format(new Date(), 'yyyy-MM-dd');

  // Students
  const wsStudents = XLSX.utils.json_to_sheet(students.map(s => ({
    'שם מלא': s.full_name || '', 'מחזור': s.cohort || '', 'יום חופש': s.free_day || '',
    'סטטוס מרחק': s.distance_status || '', 'פעיל': s.is_active !== false ? 'כן' : 'לא', 'הערות': s.notes || '',
  })));
  const wbStudents = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbStudents, wsStudents, 'תלמידים וצוות');

  // Workplaces
  const wsWorkplaces = XLSX.utils.json_to_sheet(workplaceExportRows(workplaces, farms));
  const wbWorkplaces = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbWorkplaces, wsWorkplaces, 'מקומות עבודה');

  // Vehicles
  const wsVehicles = XLSX.utils.json_to_sheet(vehicles.map(v => ({
    'שם / מספר רכב': v.name || '',
    'לוחית רישוי': v.license_plate || '',
    'ביטוח': v.insurance || '',
    'רכב הסעה': v.is_transportation ? 'כן' : 'לא',
    'כמות': v.is_transportation ? v.amount ?? '' : '',
  })));
  const wbVehicles = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbVehicles, wsVehicles, 'רכבים');

  // Assignments
  const sorted = [...assignments].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.student_name || '').localeCompare(b.student_name || '', 'he');
  });
  const wsAssignments = XLSX.utils.json_to_sheet(sorted.map(a => mapAssignmentExportRow(a, appSettings)));
  const wbAssignments = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbAssignments, wsAssignments, 'שיבוצים');

  const wsLogistics = XLSX.utils.json_to_sheet((logistics || []).map(mapLogisticsExportRow));
  const wbLogistics = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbLogistics, wsLogistics, 'לוגיסטיקה');

  const wsSummaries = XLSX.utils.json_to_sheet((summaries || []).map(mapSummaryExportRow));
  const wbSummaries = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbSummaries, wsSummaries, 'סיכום הסעות');

  const wsRequests = XLSX.utils.json_to_sheet((requests || []).map(mapRequestExportRow));
  const wbRequests = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wbRequests, wsRequests, 'בקשות הסעה');

  return [
    { name: `גיבוי_תלמידים_${today}.xlsx`, wb: wbStudents },
    { name: `גיבוי_מקומות_עבודה_${today}.xlsx`, wb: wbWorkplaces },
    { name: `גיבוי_רכבים_${today}.xlsx`, wb: wbVehicles },
    { name: `גיבוי_שיבוצים_${today}.xlsx`, wb: wbAssignments },
    { name: `גיבוי_לוגיסטיקה_${today}.xlsx`, wb: wbLogistics },
    { name: `גיבוי_סיכום_הסעות_${today}.xlsx`, wb: wbSummaries },
    { name: `גיבוי_בקשות_הסעה_${today}.xlsx`, wb: wbRequests },
  ];
}

async function exportStudents() {
  const students = await studentApi.list({ sort: 'full_name', limit: 1000 });
  const rows = students.map(s => ({
    'שם מלא': s.full_name || '',
    'מחזור': s.cohort || '',
    'יום חופש': s.free_day || '',
    'סטטוס מרחק': s.distance_status || '',
    'פעיל': s.is_active !== false ? 'כן' : 'לא',
    'הערות': s.notes || '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'תלמידים וצוות');
  downloadWorkbook(wb, `גיבוי_תלמידים_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

async function exportWorkplaces() {
  const [workplaces, farms] = await Promise.all([
    workplaceApi.list({ sort: 'name', limit: 1000 }),
    farmApi.list({ sort: 'name', limit: 1000 }),
  ]);
  const rows = workplaceExportRows(workplaces, farms);
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'מקומות עבודה');
  downloadWorkbook(wb, `גיבוי_מקומות_עבודה_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

async function exportVehicles() {
  const vehicles = await vehicleApi.list({ sort: 'name', limit: 1000 });
  const rows = vehicles.map(v => ({
    'שם / מספר רכב': v.name || '',
    'לוחית רישוי': v.license_plate || '',
    'ביטוח': v.insurance || '',
    'רכב הסעה': v.is_transportation ? 'כן' : 'לא',
    'כמות': v.is_transportation ? v.amount ?? '' : '',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'רכבים');
  downloadWorkbook(wb, `גיבוי_רכבים_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

async function exportAssignments() {
  const [assignments, settingsList] = await Promise.all([
    assignmentApi.list({ sort: 'date', limit: 10000 }),
    base44.entities.AppSettings.list(),
  ]);
  const appSettings = normalizeAppSettings(settingsList[0]);
  // Sort by date asc, then student name
  const sorted = [...assignments].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.student_name || '').localeCompare(b.student_name || '', 'he');
  });

  const rows = sorted.map(a => mapAssignmentExportRow(a, appSettings));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'שיבוצים');
  downloadWorkbook(wb, `גיבוי_שיבוצים_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

async function exportTransportationSummaries() {
  const summaries = await transportationSummaryApi.list();
  const ws = XLSX.utils.json_to_sheet((summaries || []).map(mapSummaryExportRow));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'סיכום הסעות');
  downloadWorkbook(wb, `גיבוי_סיכום_הסעות_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

async function exportLogistics() {
  const logistics = await workplaceLogisticsApi.list();
  const ws = XLSX.utils.json_to_sheet((logistics || []).map(mapLogisticsExportRow));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'לוגיסטיקה');
  downloadWorkbook(wb, `גיבוי_לוגיסטיקה_${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
}

const EXPORTS = [
  {
    key: 'students',
    label: 'תלמידים וצוות',
    desc: 'שם, מחזור, יום חופש, סטטוס מרחק, הערות',
    fn: exportStudents,
  },
  {
    key: 'workplaces',
    label: 'מקומות עבודה',
    desc: 'שם, שם משק, כתובת, ח.פ, טלפונים, מייל',
    fn: exportWorkplaces,
  },
  {
    key: 'vehicles',
    label: 'רכבים',
    desc: 'שם רכב, לוחית רישוי, ביטוח, רכב הסעה, כמות',
    fn: exportVehicles,
  },
  {
    key: 'assignments',
    label: 'שיבוצים יומיים',
    desc: 'תאריך, שם תלמיד, מקום עבודה, תפקיד, שעות, תעריף — שורה לכל שיבוץ',
    fn: exportAssignments,
  },
  {
    key: 'logistics',
    label: 'לוגיסטיקה יומית',
    desc: 'תאריך, מקום עבודה, עבודת קבלנות, כמות, תעריף',
    fn: exportLogistics,
  },
  {
    key: 'transportation',
    label: 'סיכום הסעות',
    desc: 'תאריך, רכב, התייצבות, יעד, שעת יציאה, שעת חזרה, תחום, הערות, הוזמן מ',
    fn: exportTransportationSummaries,
  },
];

export default function BackupExport() {
  const [loading, setLoading] = useState({});
  const [zipping, setZipping] = useState(false);

  const handleExport = async (item) => {
    setLoading(prev => ({ ...prev, [item.key]: true }));
    await item.fn();
    setLoading(prev => ({ ...prev, [item.key]: false }));
  };

  const handleDownloadAll = async () => {
    setZipping(true);
    const files = await buildAllWorkbooks();
    const zip = new JSZip();
    files.forEach(({ name, wb }) => {
      zip.file(name, workbookToBuffer(wb));
    });
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `גיבוי_מלא_${format(new Date(), 'yyyy-MM-dd')}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    setZipping(false);
  };

  return (
    <div className="bg-card border border-border rounded-2xl p-6 space-y-4">
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-3">
          <div className="bg-primary/10 rounded-xl p-3">
            <Database size={22} className="text-primary" />
          </div>
          <div>
            <h3 className="font-semibold text-base">הורדת גיבוי נתונים</h3>
            <p className="text-sm text-muted-foreground">גיבוי יומי מלא — כל הנתונים, כולל כל השיבוצים</p>
          </div>
        </div>
        <Button size="sm" onClick={handleDownloadAll} disabled={zipping} className="shrink-0">
          {zipping ? <Loader2 size={14} className="animate-spin ml-1" /> : <Archive size={14} className="ml-1" />}
          {zipping ? 'מכין...' : 'הורד הכל (ZIP)'}
        </Button>
      </div>


    </div>
  );
}