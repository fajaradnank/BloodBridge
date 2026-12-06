// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import AlertLists from "./AlertLists";

const minutesAgo = (m) => new Date(Date.now() - m * 60000);

// Builds one { response, request } pair
const make = (id, responseStatus, requestOverrides = {}) => ({
  response: { id: `${id}_u1`, requestId: id, status: responseStatus, distanceKm: 4.2 },
  request: {
    id,
    hospitalName: `Hospital ${id}`,
    bloodGroup: "O+",
    unitsNeeded: 2,
    urgency: "Critical",
    status: "Open",
    createdAt: minutesAgo(12),
    ...requestOverrides,
  },
});

// The data object the parent (DonorHome) normally supplies
const feed = (state) => ({ loading: false, error: false, items: [], retry: vi.fn(), ...state });

afterEach(cleanup);

describe("AlertLists", () => {
  it("shows a loading message", () => {
    render(<AlertLists alerts={feed({ loading: true })} />);
    expect(screen.queryByText("Loading your alerts...")).not.toBeNull();
  });

  it("shows both empty states when there are no alerts", () => {
    render(<AlertLists alerts={feed({ items: [] })} />);
    expect(screen.queryByText("Alerts needing a response (0)")).not.toBeNull();
    expect(screen.queryByText("No alerts need your response right now.")).not.toBeNull();
    expect(screen.queryByText("Accepted alerts")).not.toBeNull();
    expect(screen.queryByText("You have not accepted any active requests.")).not.toBeNull();
  });

  it("lists alerts with urgency, group, units, hospital, distance and time, most urgent first", () => {
    const alerts = feed({
      items: [
        make("R-routine", "Awaiting response", { urgency: "Routine", bloodGroup: "A+", unitsNeeded: 1 }),
        make("R-critical", "Awaiting response"),
      ],
    });
    const { container } = render(<AlertLists alerts={alerts} />);

    expect(screen.queryByText("Alerts needing a response (2)")).not.toBeNull();
    expect(screen.queryByText("CRITICAL")).not.toBeNull();
    expect(screen.queryByText("O+ 2 units")).not.toBeNull();
    expect(screen.queryByText("A+ 1 unit")).not.toBeNull();
    expect(screen.queryByText(/Hospital R-critical/)).not.toBeNull();
    expect(screen.queryAllByText(/4\.2 km away/).length).toBe(2);
    expect(screen.queryAllByText(/posted 12 min ago/).length).toBe(2);
    expect(container.textContent.indexOf("CRITICAL")).toBeLessThan(
      container.textContent.indexOf("ROUTINE")
    );
  });

  it("puts accepted active requests in Accepted alerts and hides closed ones", () => {
    const alerts = feed({
      items: [
        make("R-accepted", "Accepted", { hospitalName: "Accepted Hospital" }),
        make("R-closed", "Awaiting response", { status: "Fulfilled", hospitalName: "Closed Hospital" }),
      ],
    });
    render(<AlertLists alerts={alerts} />);

    expect(screen.queryByText(/Accepted Hospital/)).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Directions" })).not.toBeNull();
    expect(screen.queryByText(/Closed Hospital/)).toBeNull();
    expect(screen.queryByText("Alerts needing a response (0)")).not.toBeNull();
  });

  it("calls the handlers with the chosen alert", () => {
    const awaiting = make("R-1", "Awaiting response");
    const accepted = make("R-2", "Accepted");
    const onView = vi.fn();
    const onDirections = vi.fn();
    render(
      <AlertLists
        alerts={feed({ items: [awaiting, accepted] })}
        onView={onView}
        onDirections={onDirections}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "View" }));
    fireEvent.click(screen.getByRole("button", { name: "Directions" }));
    expect(onView).toHaveBeenCalledWith(awaiting);
    expect(onDirections).toHaveBeenCalledWith(accepted);
  });

  it("disables the buttons when no handler is given", () => {
    render(<AlertLists alerts={feed({ items: [make("R-1", "Awaiting response")] })} />);
    expect(screen.getByRole("button", { name: "View" }).disabled).toBe(true);
  });

  it("shows an error with Try again when the alerts cannot load", () => {
    const retry = vi.fn();
    render(<AlertLists alerts={feed({ error: true, retry })} />);

    expect(screen.queryByText(/We couldn't load your alerts/)).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});