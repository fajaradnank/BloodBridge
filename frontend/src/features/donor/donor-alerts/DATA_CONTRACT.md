# Donor alerts: data contract (FR10.1, FR10.2, FR11)

Proposal. Field names and statuses follow SRS v4 (A3, A6).

## requests/{requestId}   (created by the hospital side, FR6.1 / FR7)
## emergencyRequests/{requestId}   (created by the hospital side, FR6.1)
bloodGroup, unitsNeeded, unitsReceived, urgency ("Routine" | "Urgent" | "Critical"),
status ("Open" | "Partially Fulfilled" | "Fulfilled" | "Cancelled"),
hospitalId, hospitalName, hospitalAddress, createdBy, createdAt

## responses/{requestId}_{donorUid}   (created by matching, one per matched donor)
requestId, donorUid, hospitalId, donorFirstName, donorBloodGroup,
distanceKm, radiusKm,
status: "Awaiting response" | "Accepted" | "Declined" | "Withdrawn" | "Not Reached"
respondedAt, declineReason (optional),
contact {phone, email}   <- ONLY while status is "Accepted", otherwise null (NFR7)
smsDelivery, emailDelivery  (tracked separately per channel, FR10.2)
createdAt

## Rules of the game
- The donor changes only their own response: Awaiting/Not Reached -> Accepted or Declined,
  Accepted -> Withdrawn. Declined and Withdrawn are final.
- A donor can respond only while the request is Open or Partially Fulfilled.
- A hospital can read the responses of its own requests only.
- hospitalName is stored on the request so donors never need to read organisation records.