import { describe, expect, it } from "vitest";
import { agentInstructions, type AgentProfile } from "./agent";

const SITE = "https://harvard-rooms.vercel.app";
const ME: AgentProfile = {
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@college.harvard.edu",
  affiliation: {},
  libraries: ["Lamont Library", "Cabot Science Library"],
};
const CABOT = {
  Status: "Undergraduate Student",
  "Concentration/Program": "Mathematics",
  "Year of Graduation": "2028",
  "School/Affiliation": "Faculty of Arts and Sciences",
};

describe("system instructions for a booking agent", () => {
  it("hold my details and favourites, and point the agent at the feed", () => {
    const text = agentInstructions(ME, SITE);
    expect(text).toContain("- First Name: Ada\n- Last Name: Lovelace\n- Email: ada@college.harvard.edu\n");
    expect(text).toContain("- Favourite libraries: Lamont Library; Cabot Science Library. Look there first");
    expect(text).toContain(`Fetch ${SITE}/api/rooms.`);
  });

  it("book only after I say yes, and never sign in", () => {
    const text = agentInstructions(ME, SITE);
    expect(text).toContain("Book only after I say yes to a room, date and time");
    expect(text).toContain("Never sign in, or type a password or a code");
    expect(text).toContain("Never put them in a web address or send them anywhere else.");
  });

  it("book a long stay as back-to-back blocks, a minute apart", () => {
    const text = agentInstructions(ME, SITE);
    expect(text).toContain("for 11:00-17:00 at Cabot: 11:00-14:00, then 14:00-17:00");
    expect(text).toContain('once a block shows "Booking Confirmed", wait one minute before opening the `book` link again');
  });

  it("give Cabot's extra answers in its form's order, or say to ask for them", () => {
    const given = agentInstructions({ ...ME, affiliation: CABOT }, SITE);
    expect(given).toContain(
      "- Status: Undergraduate Student\n- Concentration/Program: Mathematics\n- Year of Graduation: 2028\n" +
        "- School/Affiliation: Faculty of Arts and Sciences\n",
    );
    expect(given).not.toContain("ask me for them");

    const missing = agentInstructions(ME, SITE);
    expect(missing).not.toContain("- Status:");
    expect(missing).toContain("Cabot Science Library's form also asks for a status and a school: ask me for them.");
  });

  it("leave out favourites when none are chosen", () => {
    expect(agentInstructions({ ...ME, libraries: [] }, SITE)).not.toContain("Favourite libraries");
  });

  it("fit a custom GPT's 8,000-character limit, with every detail given", () => {
    const libraries = Array.from({ length: 13 }, (_, i) => `Harvard Library Number ${i}`);
    expect(agentInstructions({ ...ME, affiliation: CABOT, libraries }, SITE).length).toBeLessThan(8000);
  });
});
