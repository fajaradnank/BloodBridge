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
  const earthRadius = 6371;
  const toRadians = (degrees) => (degrees * Math.PI) / 180;

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;

  return (
    earthRadius *
    2 *
    Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  );
}

function getFirstName(name = "") {
  return name.trim().split(/\s+/)[0] || "Donor";
}

export function matchAndRankDonors({ request, donors }) {
  const initialRadiusKm = INITIAL_RADII[request.urgency];

  if (!initialRadiusKm) {
    throw new Error("Invalid request urgency.");
  }

  const hospitalLat = request.hospitalLocation?.lat;
  const hospitalLng = request.hospitalLocation?.lng;

  if (
    typeof hospitalLat !== "number" ||
    typeof hospitalLng !== "number"
  ) {
    throw new Error("Hospital coordinates are missing.");
  }

  const compatibleGroups =
    COMPATIBLE_DONORS[request.bloodGroup];

  if (!compatibleGroups) {
    throw new Error("Invalid requested blood group.");
  }

  // Only donors with compatible blood groups, availability,
  // alert consent and known GPS coordinates are eligible.
  const eligibleDonors = donors
    .filter((donor) => {
      const hasCoordinates =
        typeof donor.location?.lat === "number" &&
        typeof donor.location?.lng === "number";

      const hasAlertConsent =
        donor.smsAlerts === true ||
        donor.emailAlerts === true;

      return (
        donor.role === "Donor" &&
        compatibleGroups.includes(donor.bloodGroup) &&
        donor.isAvailable === true &&
        hasAlertConsent &&
        hasCoordinates
      );
    })
    .map((donor) => ({
      uid: donor.uid || donor.id,
      firstName: getFirstName(donor.name),
      bloodGroup: donor.bloodGroup,
      distanceKm: calculateDistance(
        hospitalLat,
        hospitalLng,
        donor.location.lat,
        donor.location.lng
      ),
      registeredAt: donor.createdAt?.toMillis
        ? donor.createdAt.toMillis()
        : donor.createdAt?.seconds
          ? donor.createdAt.seconds * 1000
          : 0,
    }));

  const donorsWithinInitialRadius = eligibleDonors.filter(
    (donor) => donor.distanceKm <= initialRadiusKm
  );

  let radiusUsedKm = initialRadiusKm;
  let radiusExpanded = false;
  let matchingDonors = donorsWithinInitialRadius;

  // Expand the search radius once by 5 km if fewer donors
  // are found than the number of units requested.
  if (matchingDonors.length < request.unitsNeeded) {
    radiusUsedKm = initialRadiusKm + 5;
    radiusExpanded = true;

    matchingDonors = eligibleDonors.filter(
      (donor) => donor.distanceKm <= radiusUsedKm
    );
  }

  // Exact blood group matches first, then other compatible groups.
  // Within each group, nearest donors appear first.
  // Equal distances are ordered by earlier registration.
  matchingDonors.sort((a, b) => {
    const aExact = a.bloodGroup === request.bloodGroup;
    const bExact = b.bloodGroup === request.bloodGroup;

    if (aExact !== bExact) {
      return aExact ? -1 : 1;
    }

    if (a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }

    return a.registeredAt - b.registeredAt;
  });

  const rankedDonors = matchingDonors.map((donor, index) => ({
    uid: donor.uid,
    firstName: donor.firstName,
    bloodGroup: donor.bloodGroup,
    rank: index + 1,
    distanceKm: Number(donor.distanceKm.toFixed(2)),
  }));

  return {
    initialRadiusKm,
    radiusUsedKm,
    radiusExpanded,
    rankedDonors,
  };
}