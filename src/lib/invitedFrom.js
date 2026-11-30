// Usual inviter. Empty until the name is set. Keep in sync with
// server/lib/transportationSummary.js DEFAULT_INVITED_FROM and normalizeInvitedFrom.

export const DEFAULT_INVITED_FROM = "";

export function normalizeInvitedFrom(value, defaultName = DEFAULT_INVITED_FROM) {
  const name = value == null ? "" : String(value).trim();
  const usual = defaultName == null ? "" : String(defaultName).trim();
  if (!name || name === usual) return "";
  return name;
}
