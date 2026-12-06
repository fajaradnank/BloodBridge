// POST /api/blood-bank   (Vercel serverless function, Firebase Admin SDK)
import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { handle, ApiError } from "./_lib/core.js";
import { sendEmail, sendSms } from "./_lib/messaging.js";

function init() {
  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Use POST." });
  try {
    init();
    const token = (req.headers.authorization || "").replace(/^Bearer /, "");
    let user;
    try {
      user = await getAuth().verifyIdToken(token);
    } catch {
      return res.status(401).json({ error: "Please log in again." });
    }
    const result = await handle(
      { db: getFirestore(), Timestamp, sendEmail, sendSms },
      user,
      req.body || {}
    );
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof ApiError) {
      return res.status(err.status).json({ error: err.message, ...err.extra });
    }
    console.error(err);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
