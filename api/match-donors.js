require("dotenv").config();
const { db } = require("./firebaseAdmin");
const { getAuth } = require("firebase-admin/auth");
const { FieldValue } = require("firebase-admin/firestore");

const COMPATIBLE_DONORS = {
  "O-": ["O-"],
  "O+": ["O-", "O+"],
  "A-": ["O-", "A-"],
  "A+": ["O-", "O+", "A-", "A+"],
  "B-": ["O-", "B-"],
  "B+": ["O-", "O+", "B-", "B+"],
  "AB-": ["O-", "A-", "B-", "AB-"],
  "AB+": ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"],
};

const INITIAL_RADII = {
  Routine: 7,
  Urgent: 15,
  Critical: 25,
};

function calculateDistance(lat1, lng1, lat2, lng2) {
  const toRad = (value) => (value * Math.PI) / 180;
  const earthRadius = 6371;

  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) ** 2;

  return 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function firstName(name = "") {
  return name.trim().split(/\s+/)[0] || "Donor";
}

function timestampValue(value) {
  if (!value) return 0;
  if (typeof value.toMillis === "function") return value.toMillis();

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed." });
  }

  try {
    const authorization = req.headers.authorization || "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : null;

    if (!token) {
      return res.status(401).json({ error: "Authentication required." });
    }

    const decodedToken = await admin.auth().verifyIdToken(token);
    const hospitalId = decodedToken.uid;
    const { requestId, retry = false } = req.body || {};

    if (!requestId) {
      return res.status(400).json({ error: "Request ID is required." });
    }

    const orgRef = db.collection("organisations").doc(hospitalId);
    const requestRef = db.collection("requests").doc(requestId);

    const [orgSnapshot, requestSnapshot] = await Promise.all([
      orgRef.get(),
      requestRef.get(),
    ]);

    if (!orgSnapshot.exists || orgSnapshot.data().status !== "approved") {
      return res.status(403).json({ error: "Approved hospital access required." });
    }

    if (!requestSnapshot.exists) {
      return res.status(404).json({ error: "Request not found." });
    }

    const request = requestSnapshot.data();

    if (request.hospitalId !== hospitalId) {
      return res.status(403).json({ error: "You cannot match this request." });
    }

    if (request.status !== "Open") {
      return res.status(400).json({ error: "Only open requests can be matched." });
    }

    if (!retry && request.matchingStatus === "completed") {
      return res.status(409).json({ error: "Matching has already been completed." });
    }

    if (retry && request.matchingStatus !== "failed") {
      return res.status(400).json({ error: "Only failed matching can be retried." });
    }

    const hospitalLocation = request.hospitalLocation;

    if (
      !hospitalLocation ||
      !Number.isFinite(hospitalLocation.lat) ||
      !Number.isFinite(hospitalLocation.lng)
    ) {
      return res.status(400).json({ error: "Hospital location is missing." });
    }

    const compatibleGroups = COMPATIBLE_DONORS[request.bloodGroup];
    const initialRadius = INITIAL_RADII[request.urgency];

    if (!compatibleGroups || !initialRadius) {
      return res.status(400).json({ error: "Invalid blood group or urgency." });
    }

    await requestRef.update({
      matchingStatus: "processing",
      matchingStartedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    const donorSnapshot = await db
      .collection("users")
      .where("role", "==", "Donor")
      .where("isAvailable", "==", true)
      .get();

    const eligibleDonors = [];

    donorSnapshot.forEach((donorDoc) => {
      const donor = donorDoc.data();

      // The registration form currently stores alert consent in both fields.
      const hasAlertConsent =
        donor.smsAlerts === true || donor.emailAlerts === true;

      const location = donor.location;

      if (
        !hasAlertConsent ||
        !compatibleGroups.includes(donor.bloodGroup) ||
        !location ||
        !Number.isFinite(location.lat) ||
        !Number.isFinite(location.lng)
      ) {
        return;
      }

      const distanceKm = calculateDistance(
        hospitalLocation.lat,
        hospitalLocation.lng,
        location.lat,
        location.lng
      );

      eligibleDonors.push({
        uid: donorDoc.id,
        firstName: firstName(donor.name),
        bloodGroup: donor.bloodGroup,
        distanceKm,
        registeredAt: timestampValue(donor.createdAt),
      });
    });

    const withinInitialRadius = eligibleDonors.filter(
      (donor) => donor.distanceKm <= initialRadius
    );

    const radiusExpanded =
      withinInitialRadius.length < request.unitsNeeded;

    const radiusUsed = radiusExpanded ? initialRadius + 5 : initialRadius;

    const matchedDonors = eligibleDonors
      .filter((donor) => donor.distanceKm <= radiusUsed)
      .sort((a, b) => {
        const aExact = a.bloodGroup === request.bloodGroup ? 0 : 1;
        const bExact = b.bloodGroup === request.bloodGroup ? 0 : 1;

        if (aExact !== bExact) return aExact - bExact;
        if (a.distanceKm !== b.distanceKm) {
          return a.distanceKm - b.distanceKm;
        }

        return a.registeredAt - b.registeredAt;
      });

    // Save donor-facing response records separately from private distances.
    for (let start = 0; start < matchedDonors.length; start += 400) {
      const batch = db.batch();
      const chunk = matchedDonors.slice(start, start + 400);

      chunk.forEach((donor, index) => {
        const rank = start + index + 1;
        const responseId = `${requestId}_${donor.uid}`;

        const responseRef = db.collection("responses").doc(responseId);
        const privateRef = db
          .collection("privateMatchDetails")
          .doc(responseId);

        batch.set(responseRef, {
          requestId,
          donorUid: donor.uid,
          hospitalId,
          donorFirstName: donor.firstName,
          donorBloodGroup: donor.bloodGroup,
          rank,
          status: "Awaiting response",
          contact: null,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        batch.set(privateRef, {
          requestId,
          donorUid: donor.uid,
          distanceKm: Number(donor.distanceKm.toFixed(2)),
          radiusKm: radiusUsed,
          rank,
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      });

      await batch.commit();
    }

    await requestRef.update({
      radiusKm: radiusUsed,
      matchingStatus: "completed",
      matchingCount: matchedDonors.length,
      radiusExpanded,
      matchingCompletedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.status(200).json({
      success: true,
      donorsFound: matchedDonors.length,
      unitsNeeded: request.unitsNeeded,
      initialRadiusKm: initialRadius,
      radiusUsedKm: radiusUsed,
      radiusExpanded,
    });
  } catch (error) {
    console.error("Donor matching failed:", error);

    // The emergency request remains saved if matching fails.
    if (req.body?.requestId) {
      try {
        await db.collection("requests").doc(req.body.requestId).update({
          matchingStatus: "failed",
          matchingFailedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      } catch (updateError) {
        console.error("Could not update matching status:", updateError);
      }
    }

    return res.status(500).json({
      error: "Donor matching failed. The request was saved and can be retried.",
    });
  }
};