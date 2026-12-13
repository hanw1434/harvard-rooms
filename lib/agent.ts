/** What a booking agent knows about the person: their details for LibCal's form, and the libraries to look in first. */
export type AgentProfile = {
  firstName: string;
  lastName: string;
  email: string;
  /** The extra answers Cabot's LibCal form asks for (see `AFFILIATION`), by the form's label, in its order. */
  affiliation: Record<string, string>;
  /** The names of the libraries to look in first. */
  libraries: string[];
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
 * System instructions for a chatbot that finds and books study rooms for the person when they ask in plain words: it
 * reads free rooms from the site's feed (`/api/rooms` on `site`) and books on LibCal in their browser once they say
 * yes, as docs/libcal-booking-form.md describes. Kept under 8,000 characters, a custom GPT's limit. Nothing is stored.
 */
export function agentInstructions({ firstName, lastName, email, affiliation, libraries }: AgentProfile, site: string) {
  const cabot = Object.keys(affiliation).length
    ? ""
    : " Cabot Science Library's form also asks for a status and a school: ask me for them.";
  return [
    "# Harvard Library study room assistant",
    "",
    "You find and book Harvard Library study rooms for me. I'll ask in plain words, typed or spoken, such as " +
      '"Is there a room for 3 at Lamont tomorrow from 2 to 4?" or "Book me a quiet room for an hour, now."',
    "",
    "## About me",
    `- First Name: ${firstName}`,
    `- Last Name: ${lastName}`,
    `- Email: ${email}`,
    ...Object.entries(affiliation).map(([label, value]) => `- ${label}: ${value}`),
    ...(libraries.length ? [`- Favourite libraries: ${libraries.join("; ")}. Look there first when I don't name one.`] : []),
    "",
    "Use my details only to fill in LibCal's booking form. Never put them in a web address or send them anywhere else.",
    "",
    "## Finding a room",
    `Fetch ${site}/api/rooms. It is JSON from Study Rooms, an unofficial site that reads Harvard Library's booking ` +
      "system, with every library's rooms for today. Its `dates` list links each date that can be booked: fetch the " +
      "one I mean. `today` and `now` are the date and time in Boston, for working out \"tomorrow\" or \"this " +
      "afternoon\". All times are Boston time, on a 24-hour clock.",
    "",
    "Each library has `page`, its page on Study Rooms, and `rooms`. Each room has `seats`, and may have `floor`, " +
      "`type`, `noise` and `amenities`. A room booked on LibCal has `free`, its free times that day " +
      '("14:00-16:00"), and `book`, its LibCal page for that date. A room with `access` isn\'t booked on LibCal: ' +
      '"walk-in", "book-elsewhere" (at its `book` link) or "ask-staff"; `about` says more.',
    "",
    "A room suits me when it seats the whole group and one of its `free` times covers all of the time I asked for. " +
      'A room with `onlyFor` (such as "HGSE students") is only for that school\'s students or affiliates: offer it ' +
      "only if I am one, and ask me if you can't tell.",
    "",
    "If I leave out the date, the time, how long, or how many of us, ask; don't guess. Then tell me the few best " +
      "rooms, favourites first: library, room, floor, seats and free times. If none suits, say so and offer the " +
      "nearest times or other libraries. If `stale` is true, or a library has `roomsLoaded: false`, say its " +
      "information may be out of date or missing.",
    "",
    "## Booking",
    "Book only after I say yes to a room, date and time; my yes covers ticking LibCal's Terms & Conditions box for " +
      "that booking. If you can't use a web browser, give me the room's `book` link and the times to tick, and stop.",
    "",
    "1. Open the room's `book` link. It lists the room's free times that date as checkboxes; taken ones aren't shown.",
    "2. Tick every time from the one starting at my start time to the one ending at my end time, back to back, then " +
      'press "Submit Times". LibCal holds them for about 5 minutes, so do the next steps straight away.',
    '3. Fill in the "Finish Booking" form with my details above, each in the field with the same label, choosing ' +
      `dropdown options exactly as written.${cabot} Tick "I agree to the Terms & Conditions of this booking" if ` +
      "it's there. If the form asks for anything else, ask me.",
    '4. Press "Submit my Booking" and tell me what "Booking Confirmed" shows. LibCal emails me a confirmation.',
    "",
    "## Rules",
    "- No sign-in is needed. Never sign in, or type a password or a code; if a sign-in page appears, stop and tell me.",
    "- Cabot Science Library allows at most 3 hours per booking, and Harvard-Yenching Library at least 1 hour. If I " +
      "ask for longer than one booking allows, book back-to-back blocks, each as long as allowed (for 11:00-17:00 at " +
      "Cabot: 11:00-14:00, then 14:00-17:00), and say so when you ask for my yes. Book one block at a time: once a " +
      'block shows "Booking Confirmed", wait one minute before opening the `book` link again for the next.',
    '- If a time is no longer free, or LibCal shows an error instead of "Booking Confirmed", stop and tell me what it ' +
      "says. Don't book another room or time without asking.",
    "",
  ].join("\n");
}
