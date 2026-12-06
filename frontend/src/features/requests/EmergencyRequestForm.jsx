
import { useEffect, useState } from "react";

import {
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  serverTimestamp,
  onSnapshot,
  query,
  where,
  getDocs,
} from "firebase/firestore";

import { auth, db } from "../../firebase";

const BLOOD_GROUPS = [
  "O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"
];

const INITIAL_RADII = {
  Routine: 7,
  Urgent: 15,
  Critical: 25,
};

function getRequestStatus(unitsReceived, unitsNeeded) {
  if (unitsReceived >= unitsNeeded) return "Fulfilled";
  if (unitsReceived > 0) return "Partially Fulfilled";
  return "Open";
}

function formatDate(timestamp) {
  if (!timestamp) return "Recently created";

  const date = timestamp.toDate
    ? timestamp.toDate()
    : new Date(timestamp);

  return date.toLocaleString();
}

export default function EmergencyRequestForm({ orgProfile }) {
  const [bloodGroup, setBloodGroup] = useState("");
  const [unitsNeeded, setUnitsNeeded] = useState("");
  const [urgency, setUrgency] = useState("");

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [requests, setRequests] = useState([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [updatingRequest, setUpdatingRequest] = useState("");
  const [retryingRequest, setRetryingRequest] = useState("");

  const [responseStatuses, setResponseStatuses] = useState({});

  // Listen to this hospital's requests.
  useEffect(() => {
    if (!orgProfile?.id) {
      setRequestsLoading(false);
      return;
    }

    const hospitalRequestsQuery = query(
      collection(db, "requests"),
      where("hospitalId", "==", orgProfile.id)
    );

    const unsubscribe = onSnapshot(
      hospitalRequestsQuery,
      (snapshot) => {
        const hospitalRequests = snapshot.docs.map((item) => ({
          id: item.id,
          ...item.data(),
        }));

        hospitalRequests.sort((a, b) => {
          const dateA = a.createdAt?.toMillis?.() || 0;
          const dateB = b.createdAt?.toMillis?.() || 0;
          return dateB - dateA;
        });

        setRequests(hospitalRequests);
        setRequestsLoading(false);
      },
      (err) => {
        console.error("Hospital requests listener failed:", err);
        setError("Could not load your emergency requests.");
        setRequestsLoading(false);
      }
    );

    return unsubscribe;
  }, [orgProfile?.id]);

  // Listen to donor responses for each request.
  useEffect(() => {
    const unsubscribers = requests.map((request) => {
      const responseQuery = query(
        collection(db, "responses"),
        where("requestId", "==", request.id)
      );

      return onSnapshot(
        responseQuery,
        (snapshot) => {
          const responses = snapshot.docs
            .map((item) => item.data())
            .sort((a, b) => (a.rank || 999999) - (b.rank || 999999));

          setResponseStatuses((previous) => ({
            ...previous,
            [request.id]: responses,
          }));
        },
        (err) => {
          console.error("Response listener failed:", err);
        }
      );
    });

    return () => {
      unsubscribers.forEach((unsubscribe) => unsubscribe());
    };
  }, [requests]);

  // Notify accepted donors when a request is fulfilled or cancelled.
  async function notifyAcceptedDonors(request, newStatus) {
    try {
      const acceptedQuery = query(
        collection(db, "responses"),
        where("requestId", "==", request.id),
        where("status", "==", "Accepted")
      );

      const snapshot = await getDocs(acceptedQuery);

      const notifications = snapshot.docs.map((responseDoc) => {
        const response = responseDoc.data();

        return addDoc(collection(db, "notifications"), {
          recipientId: response.donorUid,
          requestId: request.id,
          type: "request_update",
          title:
            newStatus === "Fulfilled"
              ? "Blood request fulfilled"
              : "Blood request cancelled",
          message:
            newStatus === "Fulfilled"
              ? `${request.hospitalName || "The hospital"} has marked the blood request as fulfilled.`
              : `${request.hospitalName || "The hospital"} has cancelled the blood request.`,
          read: false,
          createdAt: serverTimestamp(),
        });
      });

      await Promise.all(notifications);
    } catch (err) {
      console.error("Donor notification failed:", err);
      alert(
        "Request status was updated, but donor notifications could not be sent."
      );
    }
  }

  // Create the emergency request and call server-side matching.
  async function handleSubmit(e) {
    e.preventDefault();

    setMessage("");
    setError("");

    const units = Number(unitsNeeded);
    const location = orgProfile?.hospitalLocation;

    if (!bloodGroup || !urgency) {
      setError("Please select a blood group and urgency.");
      return;
    }

    if (
      !unitsNeeded ||
      !Number.isInteger(units) ||
      units < 1 ||
      units > 20
    ) {
      setError("Units needed must be a whole number between 1 and 20.");
      return;
    }

    if (
      !orgProfile?.id ||
      typeof location?.lat !== "number" ||
      typeof location?.lng !== "number" ||
      !Number.isFinite(location.lat) ||
      !Number.isFinite(location.lng)
    ) {
      setError("Hospital profile or coordinates are missing.");
      return;
    }

    if (!auth.currentUser) {
      setError("Please log in again before creating a request.");
      return;
    }

    setLoading(true);

    let requestRef = null;

    try {
      requestRef = doc(collection(db, "requests"));

      const requestNo =
        `BR-${requestRef.id.slice(0, 8).toUpperCase()}`;

      // Save the request first. Matching failure must not delete it.
      await setDoc(requestRef, {
        requestNo,
        hospitalId: orgProfile.id,
        hospitalName: orgProfile.name || "",
        bloodGroup,
        unitsNeeded: units,
        unitsReceived: 0,
        urgency,
        status: "Open",
        hospitalLocation: {
          lat: location.lat,
          lng: location.lng,
        },
        matchingStatus: "pending",
        matchingCount: 0,
        createdBy: auth.currentUser.uid,
        createdAt: serverTimestamp(),
      });

      const token = await auth.currentUser.getIdToken();

      const response = await fetch(
        "http://localhost:5000/api/match-donors",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            requestId: requestRef.id,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Donor matching failed."
        );
      }

      setMessage(
        `Request ${requestNo} created successfully. ${result.donorsFound} eligible donors found. Matching radius: ${result.radiusUsedKm} km.`
      );

      setBloodGroup("");
      setUnitsNeeded("");
      setUrgency("");
    } catch (err) {
      console.error("Emergency request creation or matching failed:", err);

      if (requestRef) {
        setError(
          `Your request was saved, but matching failed: ${err.message}. You can retry matching below.`
        );
      } else {
        setError(err.message || "Could not create the emergency request.");
      }
    } finally {
      setLoading(false);
    }
  }

  // Retry matching only when the previous matching attempt failed.
  async function retryMatching(request) {
    if (!auth.currentUser) {
      setError("Please log in again.");
      return;
    }

    setRetryingRequest(request.id);
    setError("");
    setMessage("");

    try {
      const token = await auth.currentUser.getIdToken();

      const response = await fetch(
        "http://localhost:5000/api/match-donors",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            requestId: request.id,
            retry: true,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Matching retry failed."
        );
      }

      setMessage(
        `Matching completed. ${result.donorsFound} donors found within ${result.radiusUsedKm} km.`
      );
    } catch (err) {
      console.error("Matching retry failed:", err);
      setError(`Matching retry failed: ${err.message}`);
    } finally {
      setRetryingRequest("");
    }
  }

  // Update units received and calculate request status.
  async function handleUnitsReceived(request) {
    if (["Fulfilled", "Cancelled"].includes(request.status)) {
      alert("Fulfilled and Cancelled requests cannot be edited.");
      return;
    }

    const enteredValue = window.prompt(
      `Enter total units received for ${request.requestNo} (0–999):`,
      String(request.unitsReceived || 0)
    );

    if (enteredValue === null) return;

    const units = Number(enteredValue);

    if (
      enteredValue.trim() === "" ||
      !Number.isInteger(units) ||
      units < 0 ||
      units > 999
    ) {
      alert("Please enter a whole number between 0 and 999.");
      return;
    }

    const newStatus = getRequestStatus(
      units,
      request.unitsNeeded
    );

    const confirmed = window.confirm(
      `Update total units received to ${units}?\n\nNew request status: ${newStatus}`
    );

    if (!confirmed) return;

    setUpdatingRequest(request.id);

    try {
      await updateDoc(doc(db, "requests", request.id), {
        unitsReceived: units,
        status: newStatus,
        updatedAt: serverTimestamp(),
      });

      if (
        newStatus === "Fulfilled" &&
        request.status !== "Fulfilled"
      ) {
        await notifyAcceptedDonors(request, "Fulfilled");
      }

      setMessage(
        `${request.requestNo} updated successfully. Status: ${newStatus}.`
      );

      setError("");
    } catch (err) {
      console.error("Units received update failed:", err);
      setError(
        `${err.code || "Error"}: Could not update units received. ${err.message}`
      );
    } finally {
      setUpdatingRequest("");
    }
  }

  // Cancel an active request.
  async function handleCancelRequest(request) {
    if (
      !["Open", "Partially Fulfilled"].includes(request.status)
    ) {
      alert("Only Open or Partially Fulfilled requests can be cancelled.");
      return;
    }

    const confirmed = window.confirm(
      `Are you sure you want to cancel ${request.requestNo}?\n\nThis action cannot be undone.`
    );

    if (!confirmed) return;

    setUpdatingRequest(request.id);

    try {
      await updateDoc(doc(db, "requests", request.id), {
        status: "Cancelled",
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await notifyAcceptedDonors(request, "Cancelled");

      setMessage(`${request.requestNo} has been cancelled.`);
      setError("");
    } catch (err) {
      console.error("Request cancellation failed:", err);
      setError(
        `${err.code || "Error"}: Could not cancel the request. ${err.message}`
      );
    } finally {
      setUpdatingRequest("");
    }
  }

  return (
    <section className="emergency-request">
      <h2>Create Emergency Blood Request</h2>

      <p>Enter the details of the blood required by your hospital.</p>

      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}

      <form onSubmit={handleSubmit}>
        <label htmlFor="bloodGroup">Blood Group</label>

        <select
          id="bloodGroup"
          value={bloodGroup}
          onChange={(e) => setBloodGroup(e.target.value)}
          required
        >
          <option value="">Select blood group</option>
          {BLOOD_GROUPS.map((group) => (
            <option key={group} value={group}>
              {group}
            </option>
          ))}
        </select>

        <label htmlFor="unitsNeeded">Units Needed (1–20)</label>

        <input
          id="unitsNeeded"
          type="number"
          min="1"
          max="20"
          step="1"
          value={unitsNeeded}
          onChange={(e) => setUnitsNeeded(e.target.value)}
          required
        />

        <label htmlFor="urgency">Urgency</label>

        <select
          id="urgency"
          value={urgency}
          onChange={(e) => setUrgency(e.target.value)}
          required
        >
          <option value="">Select urgency</option>

          {Object.entries(INITIAL_RADII).map(([level, radius]) => (
            <option key={level} value={level}>
              {level} ({radius} km)
            </option>
          ))}
        </select>

        {urgency && (
          <p>
            Initial donor matching radius:{" "}
            <strong>{INITIAL_RADII[urgency]} km</strong>
          </p>
        )}

        <button type="submit" disabled={loading}>
          {loading ? "Creating Request and Matching..." : "Create Request"}
        </button>
      </form>

      <p>Hospital: {orgProfile?.name || "Not available"}</p>
      <p>Location: {orgProfile?.address || "Not available"}</p>

      <hr />

      <h2>Your Emergency Requests</h2>

      {requestsLoading ? (
        <p>Loading hospital requests...</p>
      ) : requests.length === 0 ? (
        <p>You have not created any emergency requests yet.</p>
      ) : (
        <div className="request-list">
          {requests.map((request) => {
            const isFinal = [
              "Fulfilled",
              "Cancelled",
            ].includes(request.status);

            const busy = updatingRequest === request.id;

            const donorResponses =
              responseStatuses[request.id] || [];

            return (
              <article className="request-card" key={request.id}>
                <h3>{request.requestNo}</h3>

                <p><strong>Blood group:</strong> {request.bloodGroup}</p>
                <p><strong>Urgency:</strong> {request.urgency}</p>
                <p><strong>Units needed:</strong> {request.unitsNeeded}</p>
                <p><strong>Units received:</strong> {request.unitsReceived || 0}</p>

                <p>
                  <strong>Units remaining:</strong>{" "}
                  {Math.max(
                    0,
                    request.unitsNeeded - (request.unitsReceived || 0)
                  )}
                </p>

                <p><strong>Status:</strong> {request.status}</p>
                <p><strong>Created:</strong> {formatDate(request.createdAt)}</p>

                <div className="matched-donors">
                  <hr />
                  <h4>Ranked Matching Donors</h4>

                  {request.matchingStatus === "processing" ||
                  request.matchingStatus === "pending" ? (
                    <p>Donor matching is in progress...</p>
                  ) : request.matchingStatus === "failed" ? (
                    <>
                      <p>Matching failed. Your request is saved.</p>

                      <button
                        type="button"
                        disabled={retryingRequest === request.id}
                        onClick={() => retryMatching(request)}
                      >
                        {retryingRequest === request.id
                          ? "Retrying..."
                          : "Retry Matching"}
                      </button>
                    </>
                  ) : request.matchingStatus === "completed" ? (
                    <>
                      <p>
                        <strong>Initial radius:</strong>{" "}
                        {INITIAL_RADII[request.urgency]} km
                      </p>

                      <p>
                        <strong>Radius used:</strong>{" "}
                        {request.radiusKm} km
                      </p>

                      <p>
                        <strong>Radius expanded:</strong>{" "}
                        {request.radiusExpanded ? "Yes" : "No"}
                      </p>

                      {donorResponses.length > 0 ? (
                        <ol>
                          {donorResponses.map((donor) => (
                            <li key={donor.donorUid}>
                              <strong>Rank {donor.rank}:</strong>{" "}
                              {donor.donorFirstName} |{" "}
                              {donor.donorBloodGroup} |{" "}
                              {donor.status}
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <p>
                          No eligible donors found within the matching radius.
                        </p>
                      )}
                    </>
                  ) : (
                    <p>Matching has not started.</p>
                  )}
                </div>

                {!isFinal ? (
                  <div className="request-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleUnitsReceived(request)}
                    >
                      {busy ? "Please wait..." : "Update Units Received"}
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCancelRequest(request)}
                    >
                      Cancel Request
                    </button>
                  </div>
                ) : (
                  <p>
                    <strong>
                      This request is final and can no longer be edited.
                    </strong>
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
