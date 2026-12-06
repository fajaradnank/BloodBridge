// declineReason.js
// Turns what the donor picked on the "Request Declined" screen (D03) into the
// text we store in the response's declineReason field.

import { DECLINE_REASONS } from "./alertConstants";

// The SRS sets no limit; this one is our choice.
export const REASON_MAX_LENGTH = 200;

// choice: "" | "Too far" | "Not available" | "Other"
// text:   what the donor typed (only used for "Other")
// Returns "" when nothing was chosen.
export function buildDeclineReason(choice, text = "") {
  if (!DECLINE_REASONS.includes(choice)) return "";
  if (choice !== "Other") return choice;

  const typed = String(text).trim().slice(0, REASON_MAX_LENGTH);
  return typed ? `Other: ${typed}` : "Other";
}