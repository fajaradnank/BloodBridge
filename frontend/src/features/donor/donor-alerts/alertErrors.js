// alertErrors.js
// The reasons an alert action (accept, later decline and withdraw) can fail.
// Kept free of Firebase code so screens and tests can import it easily.
//   code: "request-closed" | "already-answered" | "offline" | "not-signed-in"
//   status: for "request-closed", the status the request had ("Fulfilled" / "Cancelled")

export class AlertActionError extends Error {
  constructor(code, status) {
    super(code);
    this.name = "AlertActionError";
    this.code = code;
    this.status = status;
  }
}