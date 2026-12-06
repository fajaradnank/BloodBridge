// alertActions.js
// Things a donor can DO to an alert (FR11): accept, decline, add a decline reason, withdraw.

import { doc, runTransaction, updateDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../../../firebase";
import { REQUESTS, RESPONSES, RESPONSE_STATUS } from "./alertConstants";
import { isRequestActive } from "./alertUtils";
import { AlertActionError } from "./alertErrors";

// Shared by accept and decline. item = { response, request }.
// A "transaction" reads and writes as ONE all-or-nothing step: we look at the request
// and the response, and only save if the request is still open and the donor has not
// answered yet. That is what stops a donor answering a request that just closed.
// buildChanges(donor) returns the fields to write.
async function respond(item, buildChanges) {
  const user = auth.currentUser;
  if (!user) throw new AlertActionError("not-signed-in");
  // Firestore queues writes while offline instead of failing, so check first.
  if (navigator.onLine === false) throw new AlertActionError("offline");

  const requestRef = doc(db, REQUESTS, item.response.requestId);
  const responseRef = doc(db, RESPONSES, item.response.id);
  const userRef = doc(db, "users", user.uid);

  await runTransaction(db, async (tx) => {
    // All reads first, then the write.
    const requestSnap = await tx.get(requestRef);
    const responseSnap = await tx.get(responseRef);
    const userSnap = await tx.get(userRef);

    if (!requestSnap.exists() || !isRequestActive(requestSnap.data().status)) {
      throw new AlertActionError(
        "request-closed",
        requestSnap.exists() ? requestSnap.data().status : undefined
      );
    }

    const current = responseSnap.exists() ? responseSnap.data().status : null;
    if (current !== RESPONSE_STATUS.AWAITING && current !== RESPONSE_STATUS.NOT_REACHED) {
      throw new AlertActionError("already-answered");
    }

    // The donor's own contact details, read fresh from their profile.
    const donor = userSnap.exists() ? userSnap.data() : {};
    tx.update(responseRef, buildChanges(donor));
  });
}

// Accept: also shares the donor's own phone and email with the hospital.
export function acceptAlert(item) {
  return respond(item, (donor) => ({
    status: RESPONSE_STATUS.ACCEPTED,
    respondedAt: serverTimestamp(),
    contact: { phone: donor.phone ?? "", email: donor.email ?? "" },
  }));
}

// Decline: final. A donor responds only once per request (SRS).
export function declineAlert(item) {
  return respond(item, () => ({
    status: RESPONSE_STATUS.DECLINED,
    respondedAt: serverTimestamp(),
  }));
}

// Adds the optional reason AFTER the decline was saved (screen D03).
// Only the reason field changes; the response stays Declined.
export async function saveDeclineReason(item, reason) {
  const user = auth.currentUser;
  if (!user) throw new AlertActionError("not-signed-in");
  if (navigator.onLine === false) throw new AlertActionError("offline");

  await updateDoc(doc(db, RESPONSES, item.response.id), { declineReason: reason });
}

// Withdraw an accepted response (screen D05). Allowed only while the request is
// Open or Partially Fulfilled. The donor's phone and email are hidden again
// (contact goes back to null).
export async function withdrawAlert(item) {
  const user = auth.currentUser;
  if (!user) throw new AlertActionError("not-signed-in");
  if (navigator.onLine === false) throw new AlertActionError("offline");

  const requestRef = doc(db, REQUESTS, item.response.requestId);
  const responseRef = doc(db, RESPONSES, item.response.id);

  await runTransaction(db, async (tx) => {
    const requestSnap = await tx.get(requestRef);
    const responseSnap = await tx.get(responseRef);

    if (!requestSnap.exists() || !isRequestActive(requestSnap.data().status)) {
      throw new AlertActionError(
        "request-closed",
        requestSnap.exists() ? requestSnap.data().status : undefined
      );
    }

    if (!responseSnap.exists() || responseSnap.data().status !== RESPONSE_STATUS.ACCEPTED) {
      throw new AlertActionError("not-accepted");
    }

    tx.update(responseRef, {
      status: RESPONSE_STATUS.WITHDRAWN,
      contact: null,
      respondedAt: serverTimestamp(),
    });
  });
}