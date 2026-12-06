import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  updateDoc, // Changed from setDoc to updateDoc
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "../../firebase"; // Make sure this path is correct
import "./DonorHome.css";

function formatDate(timestamp) {
  if (!timestamp) return "Recently posted";
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  return date.toLocaleString();
}

function DonorHome({ name }) {
  const user = auth.currentUser;

  const [donor, setDonor] = useState(null);
  const [requests, setRequests] = useState([]);
  const [responses, setResponses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionLoading, setActionLoading] = useState("");

  useEffect(() => {
    if (!user) {
      setError("Please log in again to view emergency requests.");
      setLoading(false);
      return;
    }

    const unsubscribeProfile = onSnapshot(
      doc(db, "users", user.uid),
      (snapshot) => {
        if (snapshot.exists()) {
          setDonor({ id: snapshot.id, ...snapshot.data() });
        } else {
          setError("Your donor profile could not be found.");
        }
      },
      (err) => {
        console.error("Donor profile error:", err);
        setError("Could not load your donor profile.");
      }
    );

    const activeRequestsQuery = query(
      collection(db, "requests"),
      where("status", "in", ["Open", "Partially Fulfilled"])
    );

    const unsubscribeRequests = onSnapshot(
      activeRequestsQuery,
      (snapshot) => {
        setRequests(
          snapshot.docs.map((requestDoc) => ({
            id: requestDoc.id,
            ...requestDoc.data(),
          }))
        );
        setLoading(false);
      },
      (err) => {
        console.error("Emergency requests error:", err);
        setError("Could not load emergency requests. Check Firestore rules.");
        setLoading(false);
      }
    );

    const donorResponsesQuery = query(
      collection(db, "responses"),
      where("donorUid", "==", user.uid)
    );

    const unsubscribeResponses = onSnapshot(
      donorResponsesQuery,
      (snapshot) => {
        setResponses(
          snapshot.docs.map((responseDoc) => ({
            id: responseDoc.id,
            ...responseDoc.data(),
          }))
        );
      },
      (err) => {
        console.error("Donor responses error:", err);
        setError("Could not load your responses. Check Firestore rules.");
      }
    );

    return () => {
      unsubscribeProfile();
      unsubscribeRequests();
      unsubscribeResponses();
    };
  }, [user]);

  const responseByRequest = useMemo(() => {
    const map = {};
    responses.forEach((response) => {
      map[response.requestId] = response;
    });
    return map;
  }, [responses]);

  // FIXED: Only show requests where the backend created a response for this donor
  const matchingRequests = useMemo(() => {
    if (!donor || !donor.isAvailable) return [];

    return requests
      .map((request) => {
        const existingResponse = responseByRequest[request.id];

        // If the backend didn't match them (no response document), don't show it
        if (!existingResponse) return null;
        
        // If they already responded, it shows in the Accepted/Declined list
        if (existingResponse.status !== "Awaiting response") return null;

        const unitsRemaining =
          Number(request.unitsNeeded || 0) - Number(request.unitsReceived || 0);

        if (unitsRemaining <= 0) return null;

        return {
          ...request,
          unitsRemaining,
          existingResponse,
        };
      })
      .filter(Boolean)
      .sort((a, b) => {
        const urgencyOrder = { Critical: 0, Urgent: 1, Routine: 2 };
        return (
          (urgencyOrder[a.urgency] ?? 3) - (urgencyOrder[b.urgency] ?? 3)
        );
      });
  }, [donor, requests, responseByRequest]);

  const acceptedResponses = responses.filter(
    (response) => response.status === "Accepted"
  );

  const declinedResponses = responses.filter(
    (response) => response.status === "Declined"
  );

  // FIXED: Update the existing response instead of trying to create a new one
  async function respondToRequest(request, responseStatus) {
    if (!user || !donor) return;

    const responseId = `${request.id}_${user.uid}`;
    setActionLoading(responseId);

    try {
      await updateDoc(doc(db, "responses", responseId), {
        status: responseStatus,
        respondedAt: serverTimestamp(),
        declineReason:
          responseStatus === "Declined" ? "Declined by donor" : null,
        contact:
          responseStatus === "Accepted"
            ? {
                phone: donor.phone || null,
                email: donor.email || null,
              }
            : null,
      });
    } catch (err) {
      console.error("Could not submit response:", err);
      alert(err.message || "Could not submit your response. Please try again.");
    } finally {
      setActionLoading("");
    }
  }

  async function withdrawResponse(response) {
    if (!window.confirm("Are you sure you want to withdraw this response?")) {
      return;
    }

    setActionLoading(response.id);

    try {
      await updateDoc(doc(db, "responses", response.id), {
        status: "Withdrawn",
        respondedAt: serverTimestamp(),
        contact: null,
      });
    } catch (err) {
      console.error("Could not withdraw response:", err);
      alert("Could not withdraw your response. Please try again.");
    } finally {
      setActionLoading("");
    }
  }

  if (loading) {
    return (
      <div className="home-page">
        <div className="home-card">
          <p>Loading your donor dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="home-page">
      <div className="home-card">
        <h1 className="home-title">Hi {donor?.name || name || "Donor"},</h1>
        <p className="home-welcome">
          {donor?.isAvailable
            ? "Here are the emergency requests matching your blood group."
            : "You are currently unavailable to donate. Update your availability to receive requests."}
        </p>

        {error && <p className="donor-error">{error}</p>}

        <h2 className="home-heading">
          Matching emergency requests ({matchingRequests.length})
        </h2>

        {!donor?.isAvailable ? (
          <div className="home-empty">
            <strong>You are unavailable</strong>
            <p>Turn on your donor availability to see matching requests.</p>
          </div>
        ) : matchingRequests.length === 0 ? (
          <div className="home-empty">
            <strong>No matching requests right now</strong>
            <p>
              We will show requests for your blood group when they become
              available.
            </p>
          </div>
        ) : (
          <div className="request-list">
            {matchingRequests.map((request) => {
              return (
                <div className="request-card" key={request.id}>
                  <h3>{request.requestNo || "Emergency request"}</h3>

                  <p>
                    <strong>Hospital:</strong>{" "}
                    {request.hospitalName || "Hospital"}
                  </p>
                  <p>
                    <strong>Blood group:</strong> {request.bloodGroup}
                  </p>
                  <p>
                    <strong>Urgency:</strong> {request.urgency}
                  </p>
                  <p>
                    <strong>Units needed:</strong> {request.unitsRemaining}
                  </p>
                  <p>
                    <strong>Posted:</strong> {formatDate(request.createdAt)}
                  </p>

                  <div className="request-actions">
                    <button
                      type="button"
                      disabled={actionLoading === `${request.id}_${user.uid}`}
                      onClick={() => respondToRequest(request, "Accepted")}
                    >
                      {actionLoading === `${request.id}_${user.uid}`
                        ? "Please wait..."
                        : "Accept request"}
                    </button>

                    <button
                      type="button"
                      disabled={actionLoading === `${request.id}_${user.uid}`}
                      onClick={() => respondToRequest(request, "Declined")}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <h2 className="home-heading">
          Accepted requests ({acceptedResponses.length})
        </h2>

        {acceptedResponses.length === 0 ? (
          <div className="home-empty">
            <strong>No accepted requests</strong>
            <p>Requests you accept will appear here.</p>
          </div>
        ) : (
          <div className="request-list">
            {acceptedResponses.map((response) => (
              <div className="request-card" key={response.id}>
                <h3>Accepted request</h3>
                <p>
                  <strong>Blood group:</strong> {response.donorBloodGroup}
                </p>
                <p>
                  <strong>Status:</strong> {response.status}
                </p>
                <button
                  type="button"
                  disabled={actionLoading === response.id}
                  onClick={() => withdrawResponse(response)}
                >
                  {actionLoading === response.id
                    ? "Please wait..."
                    : "Withdraw response"}
                </button>
              </div>
            ))}
          </div>
        )}

        <h2 className="home-heading">
          Declined requests ({declinedResponses.length})
        </h2>

        {declinedResponses.length === 0 ? (
          <div className="home-empty">
            <p>You have not declined any requests.</p>
          </div>
        ) : (
          <div className="request-list">
            {declinedResponses.map((response) => (
              <div className="request-card" key={response.id}>
                <p>
                  <strong>Request:</strong> {response.requestId}
                </p>
                <p>
                  <strong>Status:</strong> {response.status}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default DonorHome;