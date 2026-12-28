export const DELETION_CHANGED =
  "ההסעות של הבקשה השתנו. יש לנסות למחוק שוב.";

/** Check that the chosen action still matches the linked transportations. */
export function validateLinkedDeletion({ action, status, count }) {
  if (action === undefined) {
    return { status: 409, message: "יש לבחור מה לעשות עם בקשת ההסעה" };
  }
  if (!["single", "reopen", "cancel_all"].includes(action)) {
    return { status: 400, message: "פעולת מחיקה לא חוקית" };
  }
  if (status !== "done") {
    return { status: 409, message: DELETION_CHANGED };
  }
  if (action === "single" && count <= 1) {
    return { status: 409, message: DELETION_CHANGED };
  }
  if (action === "reopen" && count !== 1) {
    return { status: 409, message: DELETION_CHANGED };
  }
  return null;
}
