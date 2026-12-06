// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";

// Replace Firebase with fakes: no real database is touched.
vi.mock("../../firebase", () => ({
  auth: { currentUser: { uid: "u1", email: "auth@example.com" } },
  db: {},
}));
vi.mock("firebase/firestore", () => ({
  doc: vi.fn((db, collectionName, id) => ({ collectionName, id })),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => "TIMESTAMP"),
}));

import { auth } from "../../firebase";
import { runTransaction } from "firebase/firestore";
import { acceptAlert } from "./alertActions";
import { REQUESTS } from "./alertConstants";

// Builds a fake transaction whose reads return the given documents.
function fakeTransaction({ request, response, user }) {
  const docs = { [REQUESTS]: request, responses: response, users: user };
  const tx = {
    get: vi.fn(async (ref) => {
      const data = docs[ref.collectionName];
      return { exists: () => data != null, data: () => data };
    }),
    update: vi.fn(),
  };
  runTransaction.mockImplementation(async (_db, work) => work(tx));
  return tx;
}

const item = { response: { id: "R-1_u1", requestId: "R-1" }, request: { id: "R-1" } };
const donor = { phone: "+923001234567", email: "donor@example.com" };

afterEach(() => {
  auth.currentUser = { uid: "u1", email: "auth@example.com" };
});

describe("acceptAlert", () => {
  it("accepts and shares the donor's own phone and email", async () => {
    const tx = fakeTransaction({
      request: { status: "Open" },
      response: { status: "Awaiting response" },
      user: donor,
    });
    await acceptAlert(item);

    expect(tx.update).toHaveBeenCalledTimes(1);
    const [ref, changes] = tx.update.mock.calls[0];
    expect(ref).toEqual({ collectionName: "responses", id: "R-1_u1" });
    expect(changes).toEqual({
      status: "Accepted",
      respondedAt: "TIMESTAMP",
      contact: { phone: "+923001234567", email: "donor@example.com" },
    });
  });

  it("lets a Not Reached donor accept", async () => {
    const tx = fakeTransaction({
      request: { status: "Partially Fulfilled" },
      response: { status: "Not Reached" },
      user: donor,
    });
    await acceptAlert(item);
    expect(tx.update).toHaveBeenCalledTimes(1);
  });

  it("saves nothing when the request is already closed", async () => {
    const tx = fakeTransaction({
      request: { status: "Fulfilled" },
      response: { status: "Awaiting response" },
      user: donor,
    });
    await expect(acceptAlert(item)).rejects.toMatchObject({
      code: "request-closed",
      status: "Fulfilled",
    });
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("saves nothing when the request no longer exists", async () => {
    const tx = fakeTransaction({
      request: null,
      response: { status: "Awaiting response" },
      user: donor,
    });
    await expect(acceptAlert(item)).rejects.toMatchObject({ code: "request-closed" });
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("saves nothing when the donor has already answered", async () => {
    const tx = fakeTransaction({
      request: { status: "Open" },
      response: { status: "Declined" },
      user: donor,
    });
    await expect(acceptAlert(item)).rejects.toMatchObject({ code: "already-answered" });
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("refuses when nobody is signed in", async () => {
    auth.currentUser = null;
    await expect(acceptAlert(item)).rejects.toMatchObject({ code: "not-signed-in" });
  });
});