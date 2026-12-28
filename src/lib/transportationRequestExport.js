export const REQUEST_STATUS_LABELS = { pending: "ממתינה", done: "בוצעה", cancelled: "בוטלה" };

export function mapRequestExportRow(row) {
  return {
    "מזהה חיצוני": row.external_id || "",
    סטטוס: REQUEST_STATUS_LABELS[row.status] || row.status || "",
    "שם המזמין": row.requester_name || "",
    "טלפון המזמין": row.requester_phone || "",
    "מטרת הנסיעה": row.purpose || "",
    "איש קשר": row.contact_name || "",
    "טלפון איש קשר": row.contact_phone || "",
    "סוג הנסיעה": row.trip_type || "",
    "מספר נוסעים": row.passengers ?? "",
    "תאריך הלוך": row.outbound?.date || "",
    "שעת הלוך": row.outbound?.time || "",
    "איסוף הלוך": row.outbound?.pickup || "",
    "יעד הלוך": row.outbound?.destination || "",
    "הערות הלוך": row.outbound?.notes || "",
    "תאריך חזור": row.inbound?.date || "",
    "שעת חזור": row.inbound?.time || "",
    "איסוף חזור": row.inbound?.pickup || "",
    "יעד חזור": row.inbound?.destination || "",
    "הערות חזור": row.inbound?.notes || "",
  };
}
