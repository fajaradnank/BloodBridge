// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import AlertDetails from "./AlertDetails";
import DeclineConfirmation from "./DeclineConfirmation";
import { AlertActionError } from "./alertErrors";

const make = () => ({
  response: { id: "R-1_u1", requestId: "R-1", status: "Awaiting response", distanceKm: 4.2 },
  request: {
    id: "R-1",
    hospitalName: "TEST Sunrise Hospital",
    bloodGroup: "O+",
    unitsNeeded: 2,
    urgency: "Critical",
    status: "Open",
    createdAt: new Date(),
  },
});

afterEach(cleanup);

describe("AlertDetails: Decline", () => {
  it("declines at once, with no confirmation step", async () => {
    const item = make();
    const onDecline = vi.fn().mockResolvedValue();
    render(<AlertDetails item={item} onBack={vi.fn()} onAccept={vi.fn()} onDecline={onDecline} />);

    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(onDecline).toHaveBeenCalledWith(item));
  });

  it("shows an error and keeps both buttons when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onDecline = vi.fn().mockRejectedValue(new Error("network"));
    render(
      <AlertDetails item={make()} onBack={vi.fn()} onAccept={vi.fn()} onDecline={onDecline} />
    );

    fireEvent.click(screen.getByRole("button", { name: "Decline" }));

    expect(await screen.findByText(/We couldn't save your response/)).not.toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Decline" }).disabled).toBe(false)
    );
    expect(screen.getByRole("button", { name: "Accept" }).disabled).toBe(false);
  });

  it("shows Request Closed with a warning when the request closed meanwhile", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onDecline = vi.fn().mockRejectedValue(new AlertActionError("request-closed", "Fulfilled"));
    render(
      <AlertDetails item={make()} onBack={vi.fn()} onAccept={vi.fn()} onDecline={onDecline} />
    );

    fireEvent.click(screen.getByRole("button", { name: "Decline" }));

    expect(
      await screen.findByText(/This request closed while you were responding/)
    ).not.toBeNull();
    expect(screen.queryByText("Request fulfilled.")).not.toBeNull();
  });
});

describe("DeclineConfirmation", () => {
  it("leaves without saving anything when no reason is chosen", () => {
    const onSaveReason = vi.fn();
    const onDone = vi.fn();
    render(<DeclineConfirmation item={make()} onSaveReason={onSaveReason} onDone={onDone} />);

    expect(screen.queryByText("Request Declined")).not.toBeNull();
    expect(screen.queryByText("No problem. Thank you for letting us know.")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Back to Home" }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onSaveReason).not.toHaveBeenCalled();
  });

  it("saves a chosen reason, then leaves", async () => {
    const item = make();
    const onSaveReason = vi.fn().mockResolvedValue();
    const onDone = vi.fn();
    render(<DeclineConfirmation item={item} onSaveReason={onSaveReason} onDone={onDone} />);

    fireEvent.click(screen.getByLabelText("Too far"));
    fireEvent.click(screen.getByRole("button", { name: "Back to Home" }));

    await waitFor(() => expect(onSaveReason).toHaveBeenCalledWith(item, "Too far"));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("shows a text box for Other and saves the typed text", async () => {
    const item = make();
    const onSaveReason = vi.fn().mockResolvedValue();
    render(<DeclineConfirmation item={item} onSaveReason={onSaveReason} onDone={vi.fn()} />);

    expect(screen.queryByLabelText("Type your reason")).toBeNull(); // hidden until Other
    fireEvent.click(screen.getByLabelText("Other"));
    fireEvent.change(screen.getByLabelText("Type your reason"), {
      target: { value: "  Family event  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Back to Home" }));

    await waitFor(() => expect(onSaveReason).toHaveBeenCalledWith(item, "Other: Family event"));
  });

  it("offers Try again when the reason could not be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onSaveReason = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce();
    const onDone = vi.fn();
    render(<DeclineConfirmation item={make()} onSaveReason={onSaveReason} onDone={onDone} />);

    fireEvent.click(screen.getByLabelText("Not available"));
    fireEvent.click(screen.getByRole("button", { name: "Back to Home" }));

    expect(await screen.findByText(/We couldn't save your reason/)).not.toBeNull();
    expect(onDone).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(onSaveReason).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("can leave without the reason after a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onSaveReason = vi.fn().mockRejectedValue(new Error("network"));
    const onDone = vi.fn();
    render(<DeclineConfirmation item={make()} onSaveReason={onSaveReason} onDone={onDone} />);

    fireEvent.click(screen.getByLabelText("Too far"));
    fireEvent.click(screen.getByRole("button", { name: "Back to Home" }));
    await screen.findByText(/We couldn't save your reason/);

    fireEvent.click(screen.getByRole("button", { name: "Back to Home" }));
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});