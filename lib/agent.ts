import { MAX_SIZE } from "./filters";
import { formatTime, toMinutes, toTime } from "./time";

/** A booking for an AI agent to make on LibCal: the person's details, when, and the room or the library to pick one in. */
export type AgentBooking = {
  firstName: string;
  lastName: string;
  email: string;
  /** "2026-12-10", with times "14:00" on the quarter hour, the end after the start. */
  date: string;
  start: string;
  end: string;
  size: number;
  /** The room chosen: its name, its library's, and its LibCal page for the date. */
  room?: { name: string; library: string; bookingUrl: string };
  /** Or the library, with its Study Rooms page for the date, time and group, for the agent to pick a room on. */
  library?: { name: string; url: string };
  /** The extra answers some libraries' LibCal forms ask for (see `AFFILIATION`), by the form's label, in its order. */
  affiliation?: Record<string, string>;
};

/**
 * The extra questions Cabot's LibCal booking form asks, in its words (docs/libcal-booking-form.md): a status, which
 * may add two more text boxes, and a school. The other LibCal libraries ask only for a name and email.
 */
export const AFFILIATION = {
  libraries: ["Cabot Science Library"],
  statuses: {
    Staff: ["Department", "Position/Title"],
    Faculty: ["Department", "Position/Title"],
    "Graduate Student": ["Concentration/Program", "Year of Graduation"],
    "Undergraduate Student": ["Concentration/Program", "Year of Graduation"],
    Alumni: ["Concentration/Program", "Year of Graduation"],
    Other: [],
  } as Record<string, string[]>,
  schools: [
    "Faculty of Arts and Sciences",
    "Division of Continuing Education",
    "Graduate School of Arts and Sciences",
    "Graduate School of Design",
    "Harvard Business School",
    "Harvard Divinity School",
    "Harvard Graduate School of Education",
    "Harvard Kennedy School",
    "Harvard Law School",
    "Harvard Library",
    "Harvard Medical School",
    "Harvard School of Dental Medicine",
    "Harvard T.H. Chan School of Public Health",
    "HUIT",
    "John A Paulson School of Engineering and Applied Sciences",
    "Radcliffe Institute",
    "Central Administration",
    "Other",
  ],
};

/**
 * Instructions for an AI agent that can use the person's browser, to book a room on LibCal for them. The agent never
 * signs in or submits on its own: the person signs in with HarvardKey and gives the final OK. Nothing here is stored.
 */
export function agentInstructions(booking: AgentBooking): string {
  const { firstName, lastName, email, date, start, end, size, room, library, affiliation = {} } = booking;
  const day = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const group = size >= MAX_SIZE ? `${MAX_SIZE} or more people` : `${size} ${size === 1 ? "person" : "people"}`;
  const lastSlot = formatTime(toTime(toMinutes(end) - 15));

  return [
    "# Book a Harvard Library study room for me",
    "",
    "You are booking a study room for me on Harvard Library's LibCal site (libcal.library.harvard.edu), using my web " +
      "browser. Follow these steps, and stop to ask me whenever something doesn't match them.",
    "",
    "## What to book",
    room ? `- Room: ${room.name}, ${room.library}` : `- Library: ${library?.name} (you pick the room)`,
    `- Date: ${day}`,
    `- Time: ${formatTime(start)} to ${formatTime(end)}, Boston time`,
    `- Group: ${group}`,
    "",
    "## My details, for LibCal's booking form",
    `- First name: ${firstName}`,
    `- Last name: ${lastName}`,
    `- Email: ${email}`,
    ...Object.entries(affiliation).map(([label, value]) => `- ${label}: ${value}`),
    "",
    "## Steps",
    room
      ? `1. Open the room's page on LibCal: ${room.bookingUrl}`
      : `1. Open ${library?.name}'s rooms on Study Rooms: ${library?.url}\n` +
        "   Open a room that seats the group and whose free times cover the whole time, and follow its \"Book a room\" " +
        "link to LibCal. If the only such rooms are limited to one school's affiliates or students, ask me first.",
    `2. On LibCal, tick every 15-minute time from ${formatTime(start)} through ${lastSlot}, then press "Submit Times".`,
    "3. If LibCal asks me to sign in (HarvardKey), stop and let me sign in myself. Never type a password or a code.",
    "4. Fill in LibCal's booking form with my details above, each in the field with the same name, choosing dropdown " +
      "options exactly as written. If it asks for anything else, ask me; don't guess.",
    "5. Before pressing the button that submits the booking, tell me exactly what you're about to book and wait for my OK.",
    "6. Once it's booked, tell me what LibCal confirms. If a time is no longer free, or LibCal won't allow the booking " +
      "(for example over its time limit), stop and tell me; don't book another time or room without asking.",
    "",
  ].join("\n");
}
