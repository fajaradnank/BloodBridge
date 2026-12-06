import { describe, it, expect } from "vitest";
import { buildDirectionsUrl } from "./directionsUrl";

describe("buildDirectionsUrl", () => {
  it("uses the hospital coordinates when it has them", () => {
    const url = buildDirectionsUrl({ hospitalLocation: { lat: 24.8607, lng: 67.0011 } });
    expect(url).toBe("https://www.google.com/maps/dir/?api=1&destination=24.8607%2C67.0011");
  });

  it("falls back to the address text", () => {
    const url = buildDirectionsUrl({ hospitalAddress: "TEST Sunrise Hospital, Karachi" });
    expect(url).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=TEST%20Sunrise%20Hospital%2C%20Karachi"
    );
  });

  it("prefers coordinates over the address", () => {
    const url = buildDirectionsUrl({
      hospitalLocation: { lat: 1, lng: 2 },
      hospitalAddress: "Somewhere",
    });
    expect(url).toContain("destination=1%2C2");
  });

  it("returns an empty string when there is no usable location", () => {
    expect(buildDirectionsUrl({})).toBe("");
    expect(buildDirectionsUrl({ hospitalAddress: "   " })).toBe("");
    expect(buildDirectionsUrl({ hospitalLocation: { lat: "1", lng: "2" } })).toBe("");
    expect(buildDirectionsUrl(undefined)).toBe("");
  });
});