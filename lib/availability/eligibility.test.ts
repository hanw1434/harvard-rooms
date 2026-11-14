import { describe, expect, it } from "vitest";
import { eligibility } from "./eligibility";

// Real wording from LibCal, recorded in fixtures/: room descriptions (each room's /space page, or the rooms list
// when it isn't cut short) after their category name, as the service passes them.
const MEDIA_STUDIO_A = // libcal-space-cabot-media-studio-a.html
  "Cabot Library Media Studios\nBoth studios include a camera and ceiling microphone that can be used in their default setup or somewhat customized. A clip-on (lav.) mic is available by request. Media Studio A includes green screen capabilities so that the background of the video can be customized. It comfortably seats two people in the recording. All video captured in the Media Studio should be recorded to a USB flash drive in the (standard) FAT32 format. The media studios work on a model of reservations and self-service. Help can be available with advance notice given at time of reservation. Scheduling through LibCal is a REQUEST that needs to be approved.";

/** Real wording with no clear signal about who may book. */
const NO_SIGNAL = {
  "a Divinity room that says nothing of who may book it": // libcal-space-divinity-g57.html
    "Group Study Spaces\nWhiteboard\nOutlets\nFood is not allowed in the group study rooms.\nCovered drinks are allowed.",
  "a room for meeting a librarian or technical specialist": // libcal-availability-cabot-2026-11-13.html
    "Cabot Library Group Study Rooms\nDescription : The Ice Cube , aka the Consultation Room is a great location to meet for individual and small-group assistance from a librarian, technical specialist or a representative from our Program Partners. It seats up to four people and has a small curated print collection area (90 linear shelf feet) on its external walls. It may be utilized together with the Discovery Bar.",
  "a Harvard-Yenching room (not a school)": // libcal-space-yenching-multimedia-202.html
    "Group Study Rooms\nThe Harvard-Yenching Multimedia Room fits 6 comfortably around a TV used for displaying movies and playing video games from the library's East Asian collections. This space features a DVD, VCR, gaming console with NES, SNES, Super Famicom, Genesis, Mega Drive, Famicom, Game Boy, and GBA. Please stop by the Circulation Desk on your way upstairs for the room key.",
  "a mic available by request (the room itself isn't)": // libcal-rooms-cabot.html, cut short by LibCal
    "Cabot Library Media Studios\nBoth studios include a camera and ceiling microphone that can be used in their default setup or somewhat customized. A clip-on (lav.) mic is available by request.",
  "a description that is only an hours widget": // libcal-rooms-tozzer.html
    'Study Rooms\n$(function(){ var week8232 = new $.LibCalWeeklyGrid( $("#s-lc-whw8232"), { iid: 4167, lid: 8232, systemTime: true }); });',
  "no description at all": "Meeting Rooms\n", // libcal-rooms-loeb.html
};

describe("eligibility", () => {
  it("hides a room LibCal books only by a request staff must approve (Cabot's Media Studios)", () => {
    expect(eligibility(MEDIA_STUDIO_A)).toEqual({ hidden: true, tag: null });
  });

  // Made up: other ways of saying it can't be booked online.
  it.each([
    "This room cannot be booked online.",
    "This room can't be booked online.",
    "This room can’t be booked online.",
    "Not bookable online; ask at the circulation desk.",
  ])(
    "hides a room that can't be booked online: %s",
    (text) => {
      expect(eligibility(text)).toEqual({ hidden: true, tag: null });
    },
  );

  it.each(Object.entries(NO_SIGNAL))("shows %s untagged", (_, text) => {
    expect(eligibility(text)).toEqual({ hidden: false, tag: null });
  });

  // No room on LibCal says this today, so these are made up in the forms such limits usually take.
  it.each([
    "Harvard Divinity School affiliates only.",
    "HARVARD DIVINITY SCHOOL AFFILIATES ONLY",
    "This room is reserved for HDS students.",
    "Open to Harvard Divinity School students, faculty and staff only.",
  ])("tags a room limited to one school's affiliates: %s", (text) => {
    expect(eligibility(text)).toEqual({ hidden: false, tag: "Divinity affiliates" });
  });

  // Made up too: no room on LibCal says this today.
  it.each([
    "Faculty and staff only.",
    "Reserved for HDS faculty and staff.",
    "This room is restricted to library staff.",
    "Faculty and staff only\nStudents may use the group study rooms instead", // paragraphs, read apart
  ])(
    "hides a room only faculty or staff may book: %s",
    (text) => {
      expect(eligibility(text)).toEqual({ hidden: true, tag: null });
    },
  );

  it("shows a room that mentions staff without limiting it to them", () => {
    expect(eligibility("Library staff can help you set up the camera.")).toEqual({ hidden: false, tag: null });
  });
});
