// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";

// Replace Firebase with fakes: no real database is touched.
vi.mock("../../firebase", () => ({
  auth: { currentUser: { uid: "u1" } },
  db: {},
}));
vi.mock("firebase/firestore", () => ({
  doc: vi.fn((db, collectionName, id) => ({ collectionName, id })),
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  serverTimestamp: vi.fn(() => "TIMESTAMP"),
}));

import { runTransaction, updateDoc } from "firebase/firestore";
import { declineAlert, saveDeclineReason } from "./alertActions";

function fakeTransaction({ request, response, user = {} }) {
  const docs = { emergencyRequests: request, responses: response, users: user };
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

describe("declineAlert", () => {
  it("saves Declined with the time and shares no contact details", async () => {
    const tx = fakeTransaction({
      request: { status: "Open" },
      response: { status: "Awaiting response" },
    });
    await declineAlert(item);

    expect(tx.update).toHaveBeenCalledTimes(1);
    const [ref, changes] = tx.update.mock.calls[0];
    expect(ref).toEqual({ collectionName: "responses", id: "R-1_u1" });
    expect(changes).toEqual({ status: "Declined", respondedAt: "TIMESTAMP" });
  });

  it("saves nothing when the request is already closed", async () => {
    const tx = fakeTransaction({
      request: { status: "Cancelled" },
      response: { status: "Awaiting response" },
    });
    await expect(declineAlert(item)).rejects.toMatchObject({
      code: "request-closed",
      status: "Cancelled",
    });
    expect(tx.update).not.toHaveBeenCalled();
  });

  it("saves nothing when the donor has already answered", async () => {
    const tx = fakeTransaction({
      request: { status: "Open" },
      response: { status: "Accepted" },
    });
    await expect(declineAlert(item)).rejects.toMatchObject({ code: "already-answered" });
    expect(tx.update).not.toHaveBeenCalled();
  });
});

describe("saveDeclineReason", () => {
  it("writes only the reason", async () => {
    updateDoc.mockResolvedValue();
    await saveDeclineReason(item, "Too far");

    expect(updateDoc).toHaveBeenCalledTimes(1);
    const [ref, changes] = updateDoc.mock.calls[0];
    expect(ref).toEqual({ collectionName: "responses", id: "R-1_u1" });
    expect(changes).toEqual({ declineReason: "Too far" });
  });
});