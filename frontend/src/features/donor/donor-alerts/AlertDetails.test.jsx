// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import AlertDetails from "./AlertDetails";
import { AlertActionError } from "./alertErrors";

const make = (requestOverrides = {}, responseOverrides = {}) => ({
  response: {
    id: "R-1_u1",
    requestId: "R-1",
    status: "Awaiting response",
    distanceKm: 4.2,
    ...responseOverrides,
  },
  request: {
    id: "R-1",
    hospitalName: "TEST Sunrise Hospital",
    bloodGroup: "O+",
    unitsNeeded: 2,
    urgency: "Critical",
    status: "Open",
    createdAt: new Date(Date.now() - 12 * 60000),
    ...requestOverrides,
  },
});

afterEach(cleanup);

describe("AlertDetails", () => {
  it("shows the request details and the privacy note", () => {
    render(<AlertDetails item={make()} onBack={vi.fn()} />);

    expect(screen.queryByText("CRITICAL")).not.toBeNull();
    expect(screen.queryByText("O+ 2 units needed")).not.toBeNull();
    expect(screen.queryByText("4.2 km")).not.toBeNull();
    expect(screen.queryByText("Open")).not.toBeNull();
    expect(screen.queryByText("Awaiting response")).not.toBeNull();
    expect(screen.queryByText(/will see your first name, phone, email/)).not.toBeNull();
    expect(screen.queryAllByText(/TEST Sunrise Hospital/).length).toBeGreaterThan(0);
  });

  it("keeps Accept and Decline disabled when no handlers are given", () => {
    render(<AlertDetails item={make()} onBack={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Accept" }).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "Decline" }).disabled).toBe(true);
  });

  it("goes back to Home", () => {
    const onBack = vi.fn();
    render(<AlertDetails item={make()} onBack={onBack} />);
    fireEvent.click(screen.getByRole("button", { name: /Back to Home/ }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("shows Request Closed (fulfilled) instead of the details", () => {
    const onBack = vi.fn();
    render(<AlertDetails item={make({ status: "Fulfilled" })} onBack={onBack} />);

    expect(screen.queryByText("Request Closed")).not.toBeNull();
    expect(screen.queryByText("Request fulfilled.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Back to Home" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("shows Request Closed (cancelled) with the cancelled message", () => {
    render(<AlertDetails item={make({ status: "Cancelled" })} onBack={vi.fn()} />);
    expect(screen.queryByText("Request cancelled.")).not.toBeNull();
    expect(
      screen.queryByText("The hospital cancelled this request. No action needed.")
    ).not.toBeNull();
  });

  it("says so when the alert is no longer available", () => {
    render(<AlertDetails item={undefined} onBack={vi.fn()} />);
    expect(screen.queryByText("This alert is no longer available.")).not.toBeNull();
  });

  it("asks for confirmation before accepting, then accepts", async () => {
    const item = make();
    const onAccept = vi.fn().mockResolvedValue();
    render(<AlertDetails item={item} onBack={vi.fn()} onAccept={onAccept} />);

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(screen.queryByText("Accept this request?")).not.toBeNull();
    expect(onAccept).not.toHaveBeenCalled(); // nothing saved yet

    fireEvent.click(screen.getByRole("button", { name: "Confirm and accept" }));
    expect(onAccept).toHaveBeenCalledWith(item);
  });

  it("does not accept when the donor cancels the confirmation", () => {
    const onAccept = vi.fn();
    render(<AlertDetails item={make()} onBack={vi.fn()} onAccept={onAccept} />);

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onAccept).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Accept" })).not.toBeNull();
  });

  it("shows an error and keeps Accept available when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onAccept = vi.fn().mockRejectedValue(new Error("network"));
    render(<AlertDetails item={make()} onBack={vi.fn()} onAccept={onAccept} />);

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and accept" }));

    expect(await screen.findByText(/We couldn't save your response/)).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Accept" })).not.toBeNull();
  });

  it("shows Request Closed with a warning when the request closed meanwhile", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onAccept = vi.fn().mockRejectedValue(new AlertActionError("request-closed", "Cancelled"));
    render(<AlertDetails item={make()} onBack={vi.fn()} onAccept={onAccept} />);

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm and accept" }));

    expect(
      await screen.findByText(/This request closed while you were responding/)
    ).not.toBeNull();
    expect(screen.queryByText("Request cancelled.")).not.toBeNull();
  });

  it("hides Accept and Decline once the donor has responded", () => {
    render(<AlertDetails item={make({}, { status: "Accepted" })} onBack={vi.fn()} />);
    expect(screen.queryByText("You have already responded to this request.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  });
});