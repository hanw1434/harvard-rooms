// Who may book a room, read from its own wording: LibCal's category name and description, or the library feed's room
// type and "what you need to know". Every pattern lives here, so adjust them here when that wording changes.

export type Eligibility = {
  /** Never shown: only faculty or staff may book it, or it can't be booked online. */
  hidden: boolean;
  /** The school whose affiliates or students alone may book it ("Divinity affiliates", "HGSE students"); null when
   * the wording gives no clear signal. */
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
 * Harvard's schools as LibCal or the library feed may name them, and the name a room only their affiliates (or
 * students) may book is tagged with; HKS and HGSE by the names their own libraries use.
 * shortcut: a sentence naming several schools gets the first one's tag; name them all if such a room appears.
 */
const SCHOOLS: [RegExp, string][] = [
  [/\bDivinity School\b|\bHDS\b/i, "Divinity"],
  [/\bLaw School\b|\bHLS\b/i, "Law"],
  [/\bBusiness School\b|\bHBS\b/i, "Business"],
  [/\bKennedy School\b|\bHKS\b/i, "HKS"],
  [/\bGraduate School of Design\b|\bGSD\b/i, "Design"],
  [/\bGraduate School of Education\b|\bHGSE\b/i, "HGSE"],
  [/\bMedical School\b|\bHMS\b/i, "Medical"],
  [/\bSchool of Dental Medicine\b|\bHSDM\b/i, "Dental"],
  [/\bSchool of Public Health\b|\bH?SPH\b/i, "Public Health"],
];

// shortcut: any limiting sentence that names faculty or staff and not students hides the room ("Help is available only
// from staff" would too); tighten it if LibCal's wording trips it.
const FACULTY_OR_STAFF = /\b(?:faculty|staff)\b/i;
const STUDENTS = /\bstudents?\b/i;
const AFFILIATES = /\baffiliates?\b/i;

/** A room's eligibility from its category name and description; each line is read as its own sentence. */
export function eligibility(text: string): Eligibility {
  const limits = text.split(/(?<=[.!?])\s+|\n/).filter((sentence) => LIMIT.test(sentence));
  const staffOnly = limits.some((sentence) => FACULTY_OR_STAFF.test(sentence) && !STUDENTS.test(sentence));
  if (staffOnly || NOT_BOOKABLE_ONLINE.some((pattern) => pattern.test(text))) return { hidden: true, tag: null };
  for (const [name, school] of SCHOOLS) {
    const sentence = limits.find((s) => name.test(s));
    if (!sentence) continue;
    // Its students when it names only them ("for HGSE Students only"), else its affiliates.
    const studentsOnly = STUDENTS.test(sentence) && !FACULTY_OR_STAFF.test(sentence) && !AFFILIATES.test(sentence);
    return { hidden: false, tag: `${school} ${studentsOnly ? "students" : "affiliates"}` };
  }
  return { hidden: false, tag: null };
}
