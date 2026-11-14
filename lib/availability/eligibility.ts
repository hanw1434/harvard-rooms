// Who may book a room, read from LibCal's own wording: its category name and description. Every pattern lives here,
// so adjust them here when LibCal's wording changes.

export type Eligibility = {
  /** Never shown: only faculty or staff may book it, or it can't be booked online. */
  hidden: boolean;
  /** The school whose affiliates alone may book it ("Divinity affiliates"); null when LibCal gives no clear signal. */
  tag: string | null;
};

/** Wording that says a room can't simply be booked online, so the app can never show it free. */
const NOT_BOOKABLE_ONLINE = [
  /needs? to be approved/i, // Cabot's Media Studios: "Scheduling through LibCal is a REQUEST that needs to be approved."
  /can(?: ?not|'t|’t) be (?:booked|reserved) online/i,
  /not bookable online/i,
];

/** Words that limit who may book, when a sentence also names who. */
const LIMIT = /\b(?:only|exclusively|reserved for|restricted to|limited to)\b/i;

/**
 * Harvard's schools as LibCal may name them, and the tag a room only their affiliates may book carries.
 * shortcut: a sentence naming several schools gets the first one's tag; name them all if such a room appears.
 */
const SCHOOLS: [RegExp, string][] = [
  [/\bDivinity School\b|\bHDS\b/i, "Divinity affiliates"],
  [/\bLaw School\b|\bHLS\b/i, "Law affiliates"],
  [/\bBusiness School\b|\bHBS\b/i, "Business affiliates"],
  [/\bKennedy School\b|\bHKS\b/i, "Kennedy School affiliates"],
  [/\bGraduate School of Design\b|\bGSD\b/i, "Design affiliates"],
  [/\bGraduate School of Education\b|\bHGSE\b/i, "Education affiliates"],
  [/\bMedical School\b|\bHMS\b/i, "Medical affiliates"],
  [/\bSchool of Dental Medicine\b|\bHSDM\b/i, "Dental affiliates"],
  [/\bSchool of Public Health\b|\bH?SPH\b/i, "Public Health affiliates"],
];

// shortcut: any limiting sentence that names faculty or staff and not students hides the room ("Help is available only
// from staff" would too); tighten it if LibCal's wording trips it.
const FACULTY_OR_STAFF = /\b(?:faculty|staff)\b/i;
const STUDENTS = /\bstudents?\b/i;

/** A room's eligibility from its category name and description; each line is read as its own sentence. */
export function eligibility(text: string): Eligibility {
  const limits = text.split(/(?<=[.!?])\s+|\n/).filter((sentence) => LIMIT.test(sentence));
  const staffOnly = limits.some((sentence) => FACULTY_OR_STAFF.test(sentence) && !STUDENTS.test(sentence));
  if (staffOnly || NOT_BOOKABLE_ONLINE.some((pattern) => pattern.test(text))) return { hidden: true, tag: null };
  const school = SCHOOLS.find(([name]) => limits.some((sentence) => name.test(sentence)));
  return { hidden: false, tag: school?.[1] ?? null };
}
