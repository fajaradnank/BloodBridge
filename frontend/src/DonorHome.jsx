
import { useEffect, useMemo, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  setDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";
import { auth, db } from "./firebase";
import "./DonorHome.css";

function calculateDistanceKm(lat1, lng1, lat2, lng2) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const earthRadiusKm = 6371;

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;

  return 2 * earthRadiusKm * Math.asin(Math.sqrt(a));
}

function formatDate(timestamp) {
  if (!timestamp) return "Recently posted";

  const date = timestamp.toDate
    ? timestamp.toDate()
    : new Date(timestamp);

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

  const matchingRequests = useMemo(() => {
    if (!donor || !donor.isAvailable || !donor.bloodGroup) return [];

    return requests
      .map((request) => {
        if (request.bloodGroup !== donor.bloodGroup) return null;

        const unitsRemaining =
          Number(request.unitsNeeded || 0) -
          Number(request.unitsReceived || 0);

        if (unitsRemaining <= 0) return null;

        const donorHasGPS =
          Number.isFinite(donor.location?.lat) &&
          Number.isFinite(donor.location?.lng);

        const hospitalHasGPS =
          Number.isFinite(request.hospitalLocation?.lat) &&
          Number.isFinite(request.hospitalLocation?.lng);

        let distanceKm = null;

        if (donorHasGPS && hospitalHasGPS) {
          distanceKm = calculateDistanceKm(
            donor.location.lat,
            donor.location.lng,
            request.hospitalLocation.lat,
            request.hospitalLocation.lng
          );

          if (
            Number.isFinite(request.radiusKm) &&
            distanceKm > request.radiusKm
          ) {
            return null;
          }
        }

        return {
          ...request,
          unitsRemaining,
          distanceKm,
          existingResponse: responseByRequest[request.id] || null,
        };
      })
      .filter(Boolean)
      .sort((a, b) => {
        const urgencyOrder = { Critical: 0, Urgent: 1, Routine: 2 };
        return (
          (urgencyOrder[a.urgency] ?? 3) -
          (urgencyOrder[b.urgency] ?? 3)
        );
      });
  }, [donor, requests, responseByRequest]);

  const acceptedResponses = responses.filter(
    (response) => response.status === "Accepted"
  );

  const declinedResponses = responses.filter(
    (response) => response.status === "Declined"
  );

  async function respondToRequest(request, responseStatus) {
    if (!user || !donor) return;

    const responseId = `${request.id}_${user.uid}`;
    setActionLoading(responseId);

    try {
      const responseRef = doc(db, "responses", responseId);
      const existingResponse = responseByRequest[request.id];

      if (existingResponse) {
        throw new Error("You have already responded to this request.");
      }

      const distanceKm = request.distanceKm;

      await setDoc(responseRef, {
        requestId: request.id,
        donorUid: user.uid,
        hospitalId: request.hospitalId,
        donorFirstName: donor.name || name || "Donor",
        donorBloodGroup: donor.bloodGroup,
        distanceKm:
          distanceKm === null ? null : Number(distanceKm.toFixed(2)),
        radiusKm: request.radiusKm ?? null,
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
        createdAt: serverTimestamp(),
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
              const existingResponse = request.existingResponse;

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
                    <strong>Matching radius:</strong> {request.radiusKm ?? "N/A"} km
                  </p>
                  <p>
                    <strong>Distance:</strong>{" "}
                    {request.distanceKm === null
                      ? "Not available"
                      : `${request.distanceKm.toFixed(1)} km`}
                  </p>
                  <p>
                    <strong>Posted:</strong> {formatDate(request.createdAt)}
                  </p>

                  {existingResponse ? (
                    <p>
                      <strong>Your response:</strong> {existingResponse.status}
                    </p>
                  ) : (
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
                  )}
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
                  <strong>Hospital:</strong> {response.hospitalId}
                </p>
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
