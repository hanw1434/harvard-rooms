import { describe, expect, it } from "vitest";
import { agentInstructions, type AgentBooking } from "./agent";

const DETAILS = { firstName: "Ada", lastName: "Lovelace", email: "ada@college.harvard.edu" };
const BOOKING_URL =
  "https://libcal.library.harvard.edu/r/accessible/availability?lid=17347&zone=0&gid=0&capacity=0&space=16846&date=2026-12-10";

describe("instructions for an agent to book a room", () => {
  const forRoom: AgentBooking = {
    ...DETAILS,
    date: "2026-12-10",
    start: "14:00",
    end: "16:00",
    size: 2,
    room: { name: "L202", library: "Cabot Science Library", bookingUrl: BOOKING_URL },
  };

  it("say what to book and the details for LibCal's form", () => {
    const text = agentInstructions(forRoom);

    expect(text).toContain("- Room: L202, Cabot Science Library");
    expect(text).toContain("- Date: Thursday, December 10, 2026");
    expect(text).toContain("- Time: 2 PM to 4 PM, Boston time");
    expect(text).toContain("- Group: 2 people");
    expect(text).toContain("- First name: Ada\n- Last name: Lovelace\n- Email: ada@college.harvard.edu");
  });

  it("add the extra answers a library's form asks for after the email, in the form's order", () => {
    const affiliation = {
      Status: "Undergraduate Student",
      "Concentration/Program": "Physics",
      "Year of Graduation": "2030",
      "School/Affiliation": "Faculty of Arts and Sciences",
    };
    const text = agentInstructions({ ...forRoom, affiliation });

    expect(text).toContain(
      "- Email: ada@college.harvard.edu\n- Status: Undergraduate Student\n- Concentration/Program: Physics\n" +
        "- Year of Graduation: 2030\n- School/Affiliation: Faculty of Arts and Sciences\n",
    );
    expect(text).toContain("choosing dropdown options exactly as written");
  });

  it("open the room's LibCal page and tick its 15-minute times, up to the last one before the end", () => {
    const text = agentInstructions(forRoom);

    expect(text).toContain(`1. Open the room's page on LibCal: ${BOOKING_URL}`);
    expect(text).toContain('tick every 15-minute time from 2 PM through 3:45 PM, then press "Submit Times"');
  });

  it("leave signing in and the final OK to the person", () => {
    const text = agentInstructions(forRoom);

    expect(text).toMatch(/sign in \(HarvardKey\), stop and let me sign in myself\. Never type a password/);
    expect(text).toMatch(/Before pressing the button that submits the booking, .* wait for my OK/);
  });

  it("with no room chosen, send the agent to the library's rooms on Study Rooms to pick one", () => {
    const url = "https://harvard-rooms.vercel.app/library/lamont?date=2026-12-10&from=14%3A00&size=8";
    const text = agentInstructions({ ...forRoom, room: undefined, size: 8, library: { name: "Lamont Library", url } });

    expect(text).toContain("- Library: Lamont Library (you pick the room)");
    expect(text).toContain(`1. Open Lamont Library's rooms on Study Rooms: ${url}`);
    expect(text).toContain("- Group: 8 or more people");
  });
});
