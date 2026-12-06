// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import AlertDirections from "./AlertDirections";
import { AlertActionError } from "./alertErrors";

const make = (requestOverrides = {}, responseOverrides = {}) => ({
  response: {
    id: "R-1_u1",
    requestId: "R-1",
    status: "Accepted",
    distanceKm: 4.2,
    ...responseOverrides,
  },
  request: {
    id: "R-1",
    hospitalName: "TEST Sunrise Hospital",
    hospitalAddress: "TEST Sunrise Hospital, Karachi",
    bloodGroup: "O+",
    unitsNeeded: 2,
    urgency: "Critical",
    status: "Open",
    createdAt: new Date(),
    ...requestOverrides,
  },
});

afterEach(cleanup);

describe("AlertDirections", () => {
  it("shows the accepted request, hospital, units and distance", () => {
    render(<AlertDirections item={make()} onBack={vi.fn()} onWithdraw={vi.fn()} />);

    expect(screen.queryByText("Directions")).not.toBeNull();
    expect(screen.queryByText("You accepted this request")).not.toBeNull();
    expect(screen.queryAllByText("TEST Sunrise Hospital").length).toBeGreaterThan(0);
    expect(screen.queryByText("O+ \u00b7 2 units")).not.toBeNull();
    expect(screen.queryByText("4.2 km")).not.toBeNull();
  });

  it("links to the map app using the hospital address", () => {
    render(<AlertDirections item={make()} onBack={vi.fn()} onWithdraw={vi.fn()} />);

    const link = screen.getByRole("link", { name: "Open directions in map app" });
    expect(link.getAttribute("href")).toContain("https://www.google.com/maps/dir/?api=1&destination=");
    expect(link.getAttribute("href")).toContain(encodeURIComponent("TEST Sunrise Hospital, Karachi"));
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("says so when the hospital has no location", () => {
    render(
      <AlertDirections
        item={make({ hospitalAddress: undefined })}
        onBack={vi.fn()}
        onWithdraw={vi.fn()}
      />
    );
    expect(screen.queryByText("The hospital's location is not available.")).not.toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("asks for confirmation before withdrawing, then withdraws", async () => {
    const item = make();
    const onWithdraw = vi.fn().mockResolvedValue();
    render(<AlertDirections item={item} onBack={vi.fn()} onWithdraw={onWithdraw} />);

    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(screen.queryByText("Withdraw from this request?")).not.toBeNull();
    expect(onWithdraw).not.toHaveBeenCalled(); // nothing saved yet

    fireEvent.click(screen.getByRole("button", { name: "Withdraw" })); // the one in the panel
    await waitFor(() => expect(onWithdraw).toHaveBeenCalledWith(item));
  });

  it("keeps the acceptance when the donor changes their mind", () => {
    const onWithdraw = vi.fn();
    render(<AlertDirections item={make()} onBack={vi.fn()} onWithdraw={onWithdraw} />);

    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep my acceptance" }));

    expect(onWithdraw).not.toHaveBeenCalled();
    expect(screen.queryByText("Withdraw from this request?")).toBeNull();
  });

  it("shows an error and keeps Withdraw available when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onWithdraw = vi.fn().mockRejectedValue(new Error("network"));
    render(<AlertDirections item={make()} onBack={vi.fn()} onWithdraw={onWithdraw} />);

    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));

    expect(await screen.findByText(/We couldn't save your response/)).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Withdraw" })).not.toBeNull();
  });

  it("shows Request Closed with a warning when the request closed meanwhile", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onWithdraw = vi
      .fn()
      .mockRejectedValue(new AlertActionError("request-closed", "Cancelled"));
    render(<AlertDirections item={make()} onBack={vi.fn()} onWithdraw={onWithdraw} />);

    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));

    expect(
      await screen.findByText(/This request closed while you were responding/)
    ).not.toBeNull();
    expect(screen.queryByText("Request cancelled.")).not.toBeNull();
  });

  it("shows Request Closed (no Withdraw) when the request is closed", () => {
    render(
      <AlertDirections
        item={make({ status: "Fulfilled" })}
        onBack={vi.fn()}
        onWithdraw={vi.fn()}
      />
    );
    expect(screen.queryByText("Request fulfilled.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("offers no directions or Withdraw when the donor is not accepted", () => {
    render(
      <AlertDirections
        item={make({}, { status: "Withdrawn" })}
        onBack={vi.fn()}
        onWithdraw={vi.fn()}
      />
    );
    expect(screen.queryByText("You are not currently accepted on this request.")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
  });
});