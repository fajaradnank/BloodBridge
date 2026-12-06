// All cross-organisation rules for FR14.3, FR15.1, FR15.2 and FR16 live here.
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const URGENCY = ["Routine", "Urgent", "Critical"];
const WINDOW_MS = 30 * 60 * 1000;
const MAX_KM = 50;

export class ApiError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

// ---------- organisation helpers ----------
// Adjust these if your organisations documents use different field names.
const orgName = (o) => o.orgName || o.organizationName || o.organisationName || o.name || "Unnamed";
const orgEmail = (o) => o.officialEmail || o.email;
const orgPhone = (o) => o.contactPhone || o.phone;
const isBank = (o) => String(o.type || "").toLowerCase().replace(/[\s_-]/g, "").includes("bloodbank");
const isApproved = (o) => String(o.status || "").trim().toLowerCase() === "approved";

export function coords(o) {
  for (const c of [o.location, o.coordinates, o.gps, o]) {
    const lat = c?.lat ?? c?.latitude;
    const lng = c?.lng ?? c?.lon ?? c?.longitude;
    if (lat != null && lat !== "" && lng != null && lng !== "") {
      return { lat: Number(lat), lng: Number(lng) };
    }
  }
  return null;
}

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

async function callerOrg(db, user) {
  const byId = await db.collection("organisations").doc(user.uid).get();
  let org = byId.exists ? { id: byId.id, ...byId.data() } : null;
  if (!org && user.email) {
    const snap = await db.collection("organisations").where("email", "==", user.email).limit(1).get();
    if (!snap.empty) org = { id: snap.docs[0].id, ...snap.docs[0].data() };
  }
  if (!org || !isApproved(org)) throw new ApiError(403, "Your organisation is not approved.");
  return org;
}

const requireHospital = (org) => {
  if (isBank(org)) throw new ApiError(403, "Only hospital staff can do this.");
};
const requireBank = (org) => {
  if (!isBank(org)) throw new ApiError(403, "Only blood bank staff can do this.");
};

function notificationData(deps, recipientId, type, requestId, text) {
  return {
    recipientId,
    type,
    relatedRequestId: requestId,
    text,
    createdAt: deps.Timestamp.now(),
    read: false,
  };
}

// NFR3: first attempt plus up to 3 retries. A failed message never undoes the request.
async function withRetry(fn) {
  for (let attempt = 0; attempt <= 3; attempt++) {
    try {
      await fn();
      return true;
    } catch (err) {
      if (attempt === 3) console.error("Message failed:", err.message);
    }
  }
  return false;
}

// ---------- FR14.3 nearby stock ----------
async function banksNear(db, hospital, bloodGroup) {
  const here = coords(hospital);
  if (!here) throw new ApiError(400, "Your hospital has no saved location.");
  const snap = await db.collection("organisations").get();
  const near = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((o) => isBank(o) && isApproved(o) && coords(o))
    .map((o) => ({ org: o, km: distanceKm(here, coords(o)) }))
    .filter((x) => x.km <= MAX_KM)
    .sort((a, b) => a.km - b.km);

  return Promise.all(
    near.map(async ({ org, km }) => {
      const inv = await db.collection("inventory").doc(org.id).get();
      const data = inv.exists ? inv.data() : {};
      return {
        org,
        id: org.id,
        name: orgName(org),
        distanceKm: Math.round(km * 10) / 10,
        units: data.units?.[bloodGroup] ?? 0,
        updatedAt: data.updatedAt?.[bloodGroup]?.toMillis() ?? null,
      };
    })
  );
}

// ---------- FR15.1 send ----------
async function send(deps, hospital, user, body) {
  const { db, Timestamp } = deps;
  const { bloodGroup, urgency } = body;
  const units = body.units;
  const bankIds = [...new Set(Array.isArray(body.bankIds) ? body.bankIds : [])];

  if (!bankIds.length) throw new ApiError(400, "Blood bank: Choose at least one blood bank.");
  if (!BLOOD_GROUPS.includes(bloodGroup)) throw new ApiError(400, "Blood group: Select a blood group.");
  if (!Number.isInteger(units) || units < 1 || units > 50)
    throw new ApiError(400, "Units: Enter a whole number from 1 to 50.");
  if (!URGENCY.includes(urgency)) throw new ApiError(400, "Urgency: Select an urgency level.");

  const near = await banksNear(db, hospital, bloodGroup);
  const banks = bankIds.map((id) => near.find((b) => b.id === id));
  if (banks.some((b) => !b || b.units < 1))
    throw new ApiError(400, "No stock: A chosen blood bank cannot be selected. Refresh the stock list.");

  const requests = db.collection("bloodBankRequests");
  const counter = db.collection("counters").doc("bloodBankRequests");

  const created = await db.runTransaction(async (tx) => {
    const pending = await tx.get(
      requests.where("hospitalId", "==", hospital.id).where("status", "==", "Pending")
    );
    const count = await tx.get(counter);
    const now = Timestamp.now();

    const duplicates = banks.filter((b) =>
      pending.docs.some((d) => {
        const r = d.data();
        return r.bloodBankId === b.id && r.bloodGroup === bloodGroup && r.expiresAt.toMillis() > now.toMillis();
      })
    );
    if (duplicates.length) {
      const names = duplicates.map((b) => b.name).join(" and ");
      throw new ApiError(
        409,
        `You already have a Pending request for ${bloodGroup} to ${names}. Cancel it or wait for a decision.`,
        { code: "duplicate" }
      );
    }

    let next = count.exists ? count.data().next : 1;
    const list = banks.map((bank) => {
      const ref = requests.doc();
      const data = {
        requestNumber: `BR-${next++}`,
        hospitalId: hospital.id,
        hospitalName: orgName(hospital),
        bloodBankId: bank.id,
        bloodBankName: bank.name,
        bloodGroup,
        units,
        urgency,
        status: "Pending",
        sentAt: now,
        expiresAt: Timestamp.fromMillis(now.toMillis() + WINDOW_MS),
        createdBy: user.uid,
        decidedAt: null,
        decidedBy: null,
      };
      tx.set(ref, data);
      tx.set(
        db.collection("notifications").doc(),
        notificationData(deps, bank.id, "bloodBankRequestSent", ref.id,
          `${urgency} request from ${orgName(hospital)}: ${units} unit(s) of ${bloodGroup}.`)
      );
      return { id: ref.id, bank, data };
    });
    tx.set(counter, { next });
    return list;
  });

  await Promise.all(
    created.flatMap(({ bank, data }) => {
      const text = `BloodBridge: ${data.urgency} request ${data.requestNumber} from ${data.hospitalName} for ${units} unit(s) of ${bloodGroup}. Respond within 30 minutes.`;
      return [
        withRetry(() => deps.sendEmail(orgEmail(bank.org), "New blood request", text)),
        withRetry(() => deps.sendSms(orgPhone(bank.org), text)),
      ];
    })
  );

  return { ids: created.map((c) => c.id) };
}

// ---------- FR15.1 cancel, FR16 confirm/decline: first action recorded wins ----------
async function changeStatus(deps, org, user, requestId, newStatus) {
  const { db, Timestamp } = deps;
  if (typeof requestId !== "string" || !requestId) throw new ApiError(400, "Missing request.");
  const ref = db.collection("bloodBankRequests").doc(requestId);
  const owner = newStatus === "Cancelled" ? "hospitalId" : "bloodBankId";

  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data()[owner] !== org.id) throw new ApiError(404, "Request not found.");
    const r = snap.data();
    const now = Timestamp.now();

    if (r.status !== "Pending") return { changed: false, status: r.status, r };
    if (r.expiresAt.toMillis() <= now.toMillis()) {
      markExpired(deps, tx, ref, r);
      return { changed: false, status: "Expired", r };
    }

    tx.update(ref, { status: newStatus, decidedAt: now, decidedBy: user.uid });
    if (newStatus !== "Cancelled") {
      tx.set(
        db.collection("notifications").doc(),
        notificationData(deps, r.hospitalId, "bloodBankRequestDecided", ref.id,
          `${r.bloodBankName} ${newStatus.toLowerCase()} request ${r.requestNumber}.`)
      );
    }
    return { changed: true, status: newStatus, r };
  });

  if (!outcome.changed) {
    throw new ApiError(409, `This request is already ${outcome.status}.`, {
      code: "changed",
      currentStatus: outcome.status,
    });
  }

  if (newStatus !== "Cancelled") {
    const { r } = outcome;
    const hospital = await db.collection("organisations").doc(r.hospitalId).get();
    if (hospital.exists) {
      await withRetry(() =>
        deps.sendEmail(orgEmail(hospital.data()), `Blood request ${newStatus.toLowerCase()}`,
          `${r.bloodBankName} ${newStatus.toLowerCase()} your request ${r.requestNumber} for ${r.units} unit(s) of ${r.bloodGroup}.`)
      );
    }
  }
  return { status: outcome.status };
}

// ---------- FR15.2 expiry (worked out when viewed, no timer) ----------
function markExpired(deps, tx, ref, r) {
  tx.update(ref, { status: "Expired", decidedAt: r.expiresAt });
  tx.set(
    deps.db.collection("notifications").doc(`expired_${ref.id}`),
    notificationData(deps, r.hospitalId, "bloodBankRequestExpired", ref.id,
      `Request ${r.requestNumber} to ${r.bloodBankName} expired with no response.`)
  );
}

async function expire(deps, org) {
  const field = isBank(org) ? "bloodBankId" : "hospitalId";
  const snap = await deps.db
    .collection("bloodBankRequests")
    .where(field, "==", org.id)
    .where("status", "==", "Pending")
    .get();
  const now = deps.Timestamp.now().toMillis();
  const overdue = snap.docs.filter((d) => d.data().expiresAt.toMillis() <= now);

  for (const doc of overdue) {
    await deps.db.runTransaction(async (tx) => {
      const fresh = await tx.get(doc.ref);
      if (fresh.data().status === "Pending") markExpired(deps, tx, doc.ref, fresh.data());
    });
  }
  return { expired: overdue.length };
}

export async function handle(deps, user, body) {
  const org = await callerOrg(deps.db, user);
  switch (body.action) {
    case "nearby": {
      requireHospital(org);
      if (!BLOOD_GROUPS.includes(body.bloodGroup)) throw new ApiError(400, "Select a blood group.");
      const banks = await banksNear(deps.db, org, body.bloodGroup);
      return { banks: banks.map(({ org: _private, ...safe }) => safe) };
    }
    case "send":
      requireHospital(org);
      return send(deps, org, user, body);
    case "cancel":
      requireHospital(org);
      return changeStatus(deps, org, user, body.requestId, "Cancelled");
    case "decide":
      requireBank(org);
      if (!["Confirmed", "Declined"].includes(body.decision)) throw new ApiError(400, "Choose Confirm or Decline.");
      return changeStatus(deps, org, user, body.requestId, body.decision);
    case "expire":
      return expire(deps, org);
    default:
      throw new ApiError(400, "Unknown action.");
  }
}
