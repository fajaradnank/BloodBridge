import { useCallback, useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { auth, db } from "../../firebase";

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
export const URGENCIES = ["Critical", "Urgent", "Routine"];

export async function callApi(action, data = {}) {
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch("/api/blood-bank", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...data }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || "Something went wrong. Please try again.");
    Object.assign(err, { status: res.status, code: body.code, currentStatus: body.currentStatus });
    throw err;
  }
  return body;
}

export function formatTime(value) {
  if (!value) return "Not updated yet";
  const date = value.toDate ? value.toDate() : new Date(value);
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return date.toDateString() === new Date().toDateString()
    ? time
    : `${date.toLocaleDateString([], { day: "numeric", month: "short" })}, ${time}`;
}

// A Pending request past its expiry time is Expired on every screen (FR15.2).
export function statusOf(r, now) {
  return r.status === "Pending" && r.expiresAt.toMillis() <= now ? "Expired" : r.status;
}

export function timeLeft(r, now) {
  const secs = Math.max(0, Math.floor((r.expiresAt.toMillis() - now) / 1000));
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")} left`;
}

// Live list of this organisation's blood bank requests, newest first.
export function useRequests(field, orgId) {
  const [requests, setRequests] = useState(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    return onSnapshot(
      query(collection(db, "bloodBankRequests"), where(field, "==", orgId)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => b.sentAt.toMillis() - a.sentAt.toMillis());
        setRequests(list);
        setError("");
      },
      (err) => {
        console.error(err);
        setError("We couldn't load your requests. Check your connection and try again.");
      }
    );
  }, [field, orgId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Record expiry (and create the hospital's notification) when overdue requests are viewed.
  const overdue = (requests || [])
    .filter((r) => r.status === "Pending" && statusOf(r, now) === "Expired")
    .map((r) => r.id)
    .join();

  const sync = useCallback(() => callApi("expire").catch((e) => console.error(e)), []);
  useEffect(() => {
    if (overdue) sync();
  }, [overdue, sync]);

  return { requests, error, now };
}
