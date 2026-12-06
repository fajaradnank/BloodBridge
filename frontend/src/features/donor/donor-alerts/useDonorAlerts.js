// useDonorAlerts.js
// Gives a screen the donor's alerts, kept live (no refreshing needed).
//   1) listens to the donor's own documents in "responses"
//   2) for each of those, listens to the matching document in "requests"
// Returns { loading, error, items, retry }, where each item is { response, request }.

import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { auth, db } from "../../../firebase";
import { REQUESTS, RESPONSES } from "./alertConstants";

export function useDonorAlerts(uid) {
  const [responses, setResponses] = useState(null); // null = not loaded yet
  const [requests, setRequests] = useState({});     // requestId -> request data (or null)
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);    // bump it to listen again

  // 1) The donor's own responses. The "where donorUid == uid" is also what
  //    the security rules require, so a donor can only ever ask for their own.
  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, RESPONSES), where("donorUid", "==", uid));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        setResponses(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setFailed(false);
      },
      (err) => {
        console.error("Could not load responses:", err);
        setFailed(true);
      }
    );
    return unsubscribe; // stop listening when the screen closes
  }, [uid, reloadKey]);

  // 2) One listener per request. We join the ids into one string so the effect
  //    only re-runs when the SET of requests really changes.
  // Only usable ids: a non-empty string without "/" (anything else would make
  // Firestore throw and blank the whole screen). A response with a bad id is skipped.
  const requestIds = responses
    ? [
        ...new Set(
          responses
            .map((r) => r.requestId)
            .filter((id) => typeof id === "string" && id !== "" && !id.includes("/"))
        ),
      ].sort()
    : [];  const idsKey = requestIds.join("|");

  useEffect(() => {
    if (!idsKey) return;
    const unsubscribers = idsKey.split("|").map((id) =>
      onSnapshot(
        doc(db, REQUESTS, id),
        (snap) => {
          setRequests((old) => ({ ...old, [id]: snap.exists() ? { id, ...snap.data() } : null }));
        },
        (err) => {
          console.error("Could not load request:", err);
          setFailed(true);
        }
      )
    );
    return () => unsubscribers.forEach((stop) => stop());
  }, [idsKey, reloadKey]);

  function retry() {
    setFailed(false);
    setResponses(null);
    setRequests({});
    setReloadKey((k) => k + 1);
  }

  const error = failed || !uid;
  const loading =
    !error && (responses === null || requestIds.some((id) => !(id in requests)));

  // Pair each response with its request. A request that no longer exists is skipped.
  const items =
    responses && !loading
      ? responses
          .map((response) => ({ response, request: requests[response.requestId] }))
          .filter((item) => item.request)
      : [];

  return { loading, error, items, retry };
}