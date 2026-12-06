import { describe, it, expect } from "vitest";
import { buildDeclineReason, REASON_MAX_LENGTH } from "./declineReason";

describe("buildDeclineReason", () => {
  it("returns an empty string when nothing was chosen", () => {
    expect(buildDeclineReason("")).toBe("");
    expect(buildDeclineReason("Something else")).toBe("");
  });

  it("returns the fixed reasons as they are", () => {
    expect(buildDeclineReason("Too far")).toBe("Too far");
    expect(buildDeclineReason("Not available", "ignored")).toBe("Not available");
  });

  it("adds the typed text to Other", () => {
    expect(buildDeclineReason("Other", "Family event")).toBe("Other: Family event");
  });

  it("returns just Other when no text was typed", () => {
    expect(buildDeclineReason("Other", "   ")).toBe("Other");
    expect(buildDeclineReason("Other")).toBe("Other");
  });

  it("trims the text and limits its length", () => {
    expect(buildDeclineReason("Other", "  abc  ")).toBe("Other: abc");
    const long = "x".repeat(REASON_MAX_LENGTH + 50);
    expect(buildDeclineReason("Other", long)).toBe(`Other: ${"x".repeat(REASON_MAX_LENGTH)}`);
  });
});