import { describe, it, expect } from "vitest";
import {
  toInternationalPhone,
  toDisplayPhone,
  maskPhone,
  readProfile,
  validate,
} from "./donorProfileUtils";

describe("toInternationalPhone", () => {
  it("accepts the common Pakistani formats", () => {
    expect(toInternationalPhone("03001234567")).toBe("+923001234567");
    expect(toInternationalPhone("0300-1234567")).toBe("+923001234567");
    expect(toInternationalPhone("0300 1234567")).toBe("+923001234567");
    expect(toInternationalPhone("+923001234567")).toBe("+923001234567");
    expect(toInternationalPhone("923001234567")).toBe("+923001234567");
  });

  it("rejects things that are not Pakistani mobile numbers", () => {
    expect(toInternationalPhone("")).toBeNull();
    expect(toInternationalPhone("123")).toBeNull();
    expect(toInternationalPhone("04001234567")).toBeNull();
    expect(toInternationalPhone("0300123456")).toBeNull(); // one digit short
  });
});

describe("toDisplayPhone and maskPhone", () => {
  it("shows a stored number in the wireframe style", () => {
    expect(toDisplayPhone("+923001234567")).toBe("0300 1234567");
  });

  it("leaves unknown text unchanged and handles a missing value", () => {
    expect(toDisplayPhone("abc")).toBe("abc");
    expect(toDisplayPhone()).toBe("");
  });

  it("hides the middle digits", () => {
    expect(maskPhone("+923123459988")).toBe("0312 \u2022\u2022\u2022 9988");
  });
});

describe("readProfile", () => {
  it("does not crash on an empty document", () => {
    const p = readProfile({});
    expect(p.name).toBe("");
    expect(p.hasLocation).toBe(false);
    expect(p.alertConsent).toBe(false);
  });

  it("treats consent as On for older donors when any channel is on", () => {
    expect(readProfile({ smsAlerts: true, emailAlerts: false }).alertConsent).toBe(true);
    expect(readProfile({ smsAlerts: false, emailAlerts: false }).alertConsent).toBe(false);
  });

  it("uses the saved alertConsent when it exists", () => {
    const p = readProfile({ alertConsent: false, smsAlerts: true, emailAlerts: true });
    expect(p.alertConsent).toBe(false);
  });

  it("only counts a location with real numbers as saved", () => {
    expect(readProfile({ location: { lat: 24.86, lng: 67.0 } }).hasLocation).toBe(true);
    expect(readProfile({ location: { lat: null, lng: null } }).hasLocation).toBe(false);
  });
});

describe("validate", () => {
  const good = {
    name: "Ayesha Khan",
    phone: "0300 1234567",
    bloodGroup: "O+",
    isAvailable: true,
    alertConsent: true,
    smsAlerts: true,
    emailAlerts: false,
  };

  it("returns no errors for a valid form", () => {
    expect(validate(good)).toEqual({});
  });

  it("requires a name of at least 2 characters", () => {
    expect(validate({ ...good, name: "A" }).name).toBeDefined();
    expect(validate({ ...good, name: "   " }).name).toBeDefined();
  });

  it("requires a valid Pakistani phone", () => {
    expect(validate({ ...good, phone: "123" }).phone).toBeDefined();
  });

  it("requires a real blood group", () => {
    expect(validate({ ...good, bloodGroup: "" }).bloodGroup).toBeDefined();
    expect(validate({ ...good, bloodGroup: "Z+" }).bloodGroup).toBeDefined();
  });

  it("needs one channel while consent is on, but not when consent is off", () => {
    const noChannels = { ...good, smsAlerts: false, emailAlerts: false };
    expect(validate(noChannels).channels).toBeDefined();
    expect(validate({ ...noChannels, alertConsent: false }).channels).toBeUndefined();
  });
});