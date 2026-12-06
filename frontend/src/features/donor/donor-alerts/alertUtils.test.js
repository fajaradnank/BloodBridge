import { describe, it, expect } from "vitest";
import {
  toDate,
  timeAgo,
  formatDistance,
  isRequestActive,
  needsResponse,
  isAcceptedAlert,
  sortAlerts,
} from "./alertUtils";

const NOW = new Date("2026-12-06T12:00:00Z");
const minutesBefore = (m) => new Date(NOW.getTime() - m * 60000);

describe("toDate", () => {
  it("handles Firestore timestamps, dates and missing values", () => {
    const date = new Date("2026-12-06T10:00:00Z");
    expect(toDate({ toDate: () => date })).toBe(date);
    expect(toDate(date)).toBe(date);
    expect(toDate(null)).toBeNull();
    expect(toDate("not a date")).toBeNull();
  });
});

describe("timeAgo", () => {
  it("describes how long ago something was posted", () => {
    expect(timeAgo(minutesBefore(0), NOW)).toBe("just now");
    expect(timeAgo(minutesBefore(12), NOW)).toBe("12 min ago");
    expect(timeAgo(minutesBefore(60), NOW)).toBe("1 hr ago");
    expect(timeAgo(minutesBefore(3 * 60), NOW)).toBe("3 hr ago");
    expect(timeAgo(minutesBefore(24 * 60), NOW)).toBe("1 day ago");
    expect(timeAgo(minutesBefore(3 * 24 * 60), NOW)).toBe("3 days ago");
  });

  it("returns an empty string when there is no time", () => {
    expect(timeAgo(undefined, NOW)).toBe("");
  });
});

describe("formatDistance", () => {
  it("shows one decimal and the word away", () => {
    expect(formatDistance(4.2)).toBe("4.2 km away");
    expect(formatDistance(14)).toBe("14.0 km away");
  });

  it("returns an empty string for missing or invalid numbers", () => {
    expect(formatDistance(undefined)).toBe("");
    expect(formatDistance(NaN)).toBe("");
    expect(formatDistance("4.2")).toBe("");
  });
});

describe("isRequestActive", () => {
  it("is true only for Open and Partially Fulfilled", () => {
    expect(isRequestActive("Open")).toBe(true);
    expect(isRequestActive("Partially Fulfilled")).toBe(true);
    expect(isRequestActive("Fulfilled")).toBe(false);
    expect(isRequestActive("Cancelled")).toBe(false);
  });
});

describe("needsResponse and isAcceptedAlert", () => {
  const item = (responseStatus, requestStatus) => ({
    response: { status: responseStatus },
    request: { status: requestStatus },
  });

  it("lists awaiting alerts of active requests", () => {
    expect(needsResponse(item("Awaiting response", "Open"))).toBe(true);
    expect(needsResponse(item("Awaiting response", "Partially Fulfilled"))).toBe(true);
  });

  it("keeps Not Reached donors able to respond", () => {
    expect(needsResponse(item("Not Reached", "Open"))).toBe(true);
  });

  it("leaves out answered alerts and closed requests", () => {
    expect(needsResponse(item("Accepted", "Open"))).toBe(false);
    expect(needsResponse(item("Declined", "Open"))).toBe(false);
    expect(needsResponse(item("Awaiting response", "Fulfilled"))).toBe(false);
    expect(needsResponse(item("Awaiting response", "Cancelled"))).toBe(false);
  });

  it("lists accepted alerts only while the request is active", () => {
    expect(isAcceptedAlert(item("Accepted", "Open"))).toBe(true);
    expect(isAcceptedAlert(item("Accepted", "Fulfilled"))).toBe(false);
    expect(isAcceptedAlert(item("Withdrawn", "Open"))).toBe(false);
  });

  it("handles a missing request or response", () => {
    expect(needsResponse({ response: { status: "Awaiting response" }, request: null })).toBe(false);
    expect(isAcceptedAlert({ response: null, request: { status: "Open" } })).toBe(false);
  });
});

describe("sortAlerts", () => {
  it("puts Critical first, then Urgent, then Routine, newest first within each", () => {
    const make = (id, urgency, minutesOld) => ({
      id,
      request: { urgency, createdAt: minutesBefore(minutesOld) },
    });
    const sorted = sortAlerts([
      make("routine", "Routine", 5),
      make("urgent-old", "Urgent", 90),
      make("critical", "Critical", 120),
      make("urgent-new", "Urgent", 10),
    ]);
    expect(sorted.map((i) => i.id)).toEqual(["critical", "urgent-new", "urgent-old", "routine"]);
  });
});