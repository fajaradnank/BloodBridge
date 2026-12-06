// directionsUrl.js
// Builds a Google Maps link that opens directions to the hospital.
// It is a plain link (no API key). On a phone it opens the map app.

// request.hospitalLocation = { lat, lng } is preferred; otherwise the address text.
// Returns "" when the request has neither.
export function buildDirectionsUrl(request) {
  const place = request?.hospitalLocation;
  let destination = "";

  if (place && typeof place.lat === "number" && typeof place.lng === "number") {
    destination = `${place.lat},${place.lng}`;
  } else if (typeof request?.hospitalAddress === "string" && request.hospitalAddress.trim()) {
    destination = request.hospitalAddress.trim();
  }

  if (!destination) return "";
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}