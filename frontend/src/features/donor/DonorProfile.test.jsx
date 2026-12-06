
// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

// Replace Firebase with fakes so the tests never touch the real project.
vi.mock("./firebase", () => ({
  auth: { currentUser: { uid: "u1", providerData: [] } },
  db: {},
}));
vi.mock("firebase/auth", () => ({
  PhoneAuthProvider: vi.fn(),
  RecaptchaVerifier: vi.fn(),
  updatePhoneNumber: vi.fn(),
  linkWithCredential: vi.fn(),
}));
vi.mock("firebase/firestore", () => ({
  doc: vi.fn(() => "docRef"),
  getDoc: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => "TIMESTAMP"),
}));

import { PhoneAuthProvider } from "firebase/auth";
import { getDoc, updateDoc } from "firebase/firestore";
import DonorProfile from "./DonorProfile";

const savedDonor = {
  name: "Test Donor",
  phone: "+923001234567",
  email: "donor@example.com",
  bloodGroup: "O+",
  location: { text: "Current location (GPS)", lat: 24.86, lng: 67.0 },
  isAvailable: true,
  alertConsent: true,
  smsAlerts: true,
  emailAlerts: true,
  role: "Donor",
};

beforeEach(() => {
  vi.clearAllMocks();
  getDoc.mockResolvedValue({ exists: () => true, data: () => savedDonor });
  updateDoc.mockResolvedValue();
});
afterEach(cleanup);

function clickSave() {
  fireEvent.click(screen.getByRole("button", { name: /save changes/i }));
}

describe("DonorProfile", () => {
  it("loads and shows the saved details", async () => {
    render(<DonorProfile />);
    expect(await screen.findByDisplayValue("Test Donor")).toBeTruthy();
    expect(screen.getByDisplayValue("0300 1234567")).toBeTruthy();
    expect(screen.getByDisplayValue("donor@example.com")).toBeTruthy();
  });

  it("blocks saving when the name is too short", async () => {
    render(<DonorProfile />);
    const name = await screen.findByLabelText("Full name *");
    fireEvent.change(name, { target: { name: "name", value: "A" } });
    clickSave();

    expect(await screen.findByText("Enter your full name (at least 2 characters).")).toBeTruthy();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("blocks saving an invalid phone number and sends no SMS", async () => {
    render(<DonorProfile />);
    const phone = await screen.findByLabelText("Phone *");
    fireEvent.change(phone, { target: { name: "phone", value: "123" } });
    clickSave();

    expect(
      await screen.findByText("Enter a valid Pakistani mobile number, e.g. 03XXXXXXXXX.")
    ).toBeTruthy();
    expect(updateDoc).not.toHaveBeenCalled();
    expect(PhoneAuthProvider).not.toHaveBeenCalled();
  });

  it("blocks saving when consent is on and no channel is selected", async () => {
    render(<DonorProfile />);
    await screen.findByDisplayValue("Test Donor");
    fireEvent.click(screen.getByLabelText("SMS"));
    fireEvent.click(screen.getByLabelText("Email"));
    clickSave();

    expect(
      await screen.findByText("Select at least one channel while Alert consent is on.")
    ).toBeTruthy();
    expect(updateDoc).not.toHaveBeenCalled();
  });

  it("saves other changes without sending an SMS when the phone is unchanged", async () => {
    render(<DonorProfile />);
    const name = await screen.findByLabelText("Full name *");
    fireEvent.change(name, { target: { name: "name", value: "New Name" } });
    clickSave();

    await waitFor(() => expect(updateDoc).toHaveBeenCalledTimes(1));
    const saved = updateDoc.mock.calls[0][1];
    expect(saved.name).toBe("New Name");
    expect("phone" in saved).toBe(false); // the phone was not touched
    expect(PhoneAuthProvider).not.toHaveBeenCalled(); // and no code was requested
  });

  it("keeps the form and shows an error when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    updateDoc.mockRejectedValue(new Error("network"));
    render(<DonorProfile />);
    const name = await screen.findByLabelText("Full name *");
    fireEvent.change(name, { target: { name: "name", value: "New Name" } });
    clickSave();

    expect(
      await screen.findByText("We couldn't save your changes. Your old details are kept. Try again.")
    ).toBeTruthy();
    expect(screen.getByDisplayValue("New Name")).toBeTruthy(); // what the donor typed is kept
  });
});