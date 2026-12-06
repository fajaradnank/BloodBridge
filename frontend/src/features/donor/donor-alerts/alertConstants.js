// alertConstants.js
// The exact names used for donor alerts (FR10.1, FR10.2, FR11).
// They match SRS v4 Appendix A3 word for word, so every screen spells them the same.

// Firestore collection names
export const REQUESTS = "emergencyRequests";
export const RESPONSES = "responses";

// Emergency request status (A3)
export const REQUEST_STATUS = {
  OPEN: "Open",
  PARTIAL: "Partially Fulfilled",
  FULFILLED: "Fulfilled",
  CANCELLED: "Cancelled",
};

// Donor response status, one per donor per request (A3.4)
export const RESPONSE_STATUS = {
  AWAITING: "Awaiting response",
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
  NOT_REACHED: "Not Reached",
};

export const URGENCY = {
  ROUTINE: "Routine",
  URGENT: "Urgent",
  CRITICAL: "Critical",
};

// Lower number = shown first
export const URGENCY_RANK = {
  [URGENCY.CRITICAL]: 0,
  [URGENCY.URGENT]: 1,
  [URGENCY.ROUTINE]: 2,
};

// Optional reasons when declining (FR11)
export const DECLINE_REASONS = ["Too far", "Not available", "Other"];