// alertUtils.js
// Small pure helper functions for the donor alert screens.
// An "item" is { response, request }: the donor's response record plus its request.

import { REQUEST_STATUS, RESPONSE_STATUS, URGENCY_RANK } from "./alertConstants";

// Firestore gives times as Timestamp objects (they have a toDate() method).
// This turns a Timestamp, Date or number into a normal Date, or null if there is none.
export function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === "function") return value.toDate();
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// "12 min ago", "1 hr ago" ... (the wireframe's "posted 12 min ago")
// "now" can be passed in, which makes this easy to test.
export function timeAgo(value, now = new Date()) {
  const date = toDate(value);
  if (!date) return "";
  const minutes = Math.floor((now - date) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} ago`;
}

// 4.2 -> "4.2 km away". Returns "" when there is no usable number.
export function formatDistance(km) {
  if (typeof km !== "number" || !Number.isFinite(km)) return "";
  return `${km.toFixed(1)} km away`;
}

// A request is active while it is Open or Partially Fulfilled (FR6.2).
export function isRequestActive(status) {
  return status === REQUEST_STATUS.OPEN || status === REQUEST_STATUS.PARTIAL;
}

// FR10.1: "alerts needing a response" = request still active AND donor has not answered.
// A Not Reached donor still gets the in-app alert and can respond (FR10.2).
export function needsResponse(item) {
  const { response, request } = item;
  if (!response || !request) return false;
  const waiting =
    response.status === RESPONSE_STATUS.AWAITING ||
    response.status === RESPONSE_STATUS.NOT_REACHED;
  return waiting && isRequestActive(request.status);
}

// FR10.1: "accepted alerts" = donor accepted AND the request is still active.
export function isAcceptedAlert(item) {
  const { response, request } = item;
  if (!response || !request) return false;
  return response.status === RESPONSE_STATUS.ACCEPTED && isRequestActive(request.status);
}

// Critical first, then Urgent, then Routine. Same urgency: newest first.
// (The SRS does not fix an order; the wireframe lists the most urgent first.)
export function sortAlerts(items) {
  return [...items].sort((a, b) => {
    const rankA = URGENCY_RANK[a.request.urgency] ?? 99;
    const rankB = URGENCY_RANK[b.request.urgency] ?? 99;
    if (rankA !== rankB) return rankA - rankB;
    const timeA = toDate(a.request.createdAt)?.getTime() ?? 0;
    const timeB = toDate(b.request.createdAt)?.getTime() ?? 0;
    return timeB - timeA;
  });
}