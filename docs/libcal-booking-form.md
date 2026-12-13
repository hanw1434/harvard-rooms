# Booking a Harvard Library study room on LibCal: the form, field by field

Reference for an AI agent that books a study room on Harvard Library's LibCal site
(`https://libcal.library.harvard.edu`). Everything here was read from the live site on 2026-12-10,
without logging in. LibCal can change, so check the page if a field looks different.

The booking agent's instructions (`agentInstructions` in `lib/agent.ts`, set up at `/agent`) follow this
document, and the setup form asks for Cabot's extra fields (`AFFILIATION`): change them with it.

## The flow

1. Open the room's accessible availability page:
   `https://libcal.library.harvard.edu/r/accessible/availability?lid=<location id>&zone=0&gid=0&capacity=0&space=<room id>&date=<YYYY-MM-DD>`
   No Harvard Key login is needed.
2. The page lists the room's time slots for that date as checkboxes, one per slot
   (for example `11:00AM - 11:15AM`). Slots that are taken don't appear. Tick every slot
   you want, back to back, then press **Submit Times**.
3. A **Finish Booking** form appears on the same page. It shows the room, date and time, and
   says the slots are "held for you until <time>", about 5 minutes. Fill in the form and press
   **Submit my Booking** before that time, or the hold lapses and someone else can take the slots.
4. Success shows **Booking Confirmed** with the room, date, time, name and email. LibCal emails
   a confirmation to the address given.

To book more than one block (because of a maximum length), go back to step 1 for each block,
one at a time, waiting one minute after each **Booking Confirmed** before starting the next.
The form asks for everything again every time.

## Library and room ids

| Library | Location id (`lid`) | Slot length | Notes |
| --- | --- | --- | --- |
| Cabot Science Library | 2521 | 15 min | Max 3 hours per booking. Open 24 hours. Extra required fields (see below). |
| Harvard Divinity School Library | 3541 | | Rooms can be booked any hours the library is open. |
| Loeb Music Library | 22888 | | No Terms checkbox on the form. |
| Harvard-Yenching Library | 14562 | 30 min | Minimum booking 1 hour: a single 30-minute slot does nothing when submitted. |
| Tozzer Library | 17347 | 15 min | Closed weekends. |

Room ids are the number in each room's `/space/<id>` link on LibCal, for example Cabot's
Group Study Room L211 is `16847`.

## The form at every library

Always present:

| Field | Input type | Required | Notes |
| --- | --- | --- | --- |
| First Name | text box | yes | |
| Last Name | text box | yes | |
| Email | text box (email) | yes | Confirmation goes here. |
| I agree to the Terms & Conditions of this booking. | checkbox | yes | Not on Loeb's form. The Terms are a pop-up from the "Terms & Conditions" link. |

At Divinity, Loeb, Yenching and Tozzer that is the whole form.

## Cabot Science Library's extra fields

Cabot's form adds two dropdowns, both required, shown between Email and the Terms checkbox:

**Status** (dropdown, required). Options, exactly as written:

```
Staff
Faculty
Graduate Student
Undergraduate Student
Alumni
Other
```

**School/Affiliation** (dropdown, required). Options, exactly as written:

```
Faculty of Arts and Sciences
Division of Continuing Education
Graduate School of Arts and Sciences
Graduate School of Design
Harvard Business School
Harvard Divinity School
Harvard Graduate School of Education
Harvard Kennedy School
Harvard Law School
Harvard Library
Harvard Medical School
Harvard School of Dental Medicine
Harvard T.H. Chan School of Public Health
HUIT
John A Paulson School of Engineering and Applied Sciences
Radcliffe Institute
Central Administration
Other
```

Choosing a **Status** reveals more fields right after it. All are free-text boxes marked
required (`*`):

| Status | Fields that appear |
| --- | --- |
| Staff | Department (text box), Position/Title (text box) |
| Faculty | Department (text box), Position/Title (text box) |
| Graduate Student | Concentration/Program (text box), Year of Graduation (text box) |
| Undergraduate Student | Concentration/Program (text box), Year of Graduation (text box) |
| Alumni | Concentration/Program (text box), Year of Graduation (text box) |
| Other | none |

Year of Graduation is a text box, not a dropdown: type the year, for example `2030`.
The choice of School/Affiliation reveals nothing extra.

Cabot's Terms & Conditions say only: "Maximum reservation is for 3 hours."

## What to ask the person before booking

- Always: first name, last name, email.
- For Cabot, also: status (one of the six above), school/affiliation (one of the list above), and
  - Staff or Faculty: department and position/title;
  - Graduate Student, Undergraduate Student or Alumni: concentration/program and year of graduation.
- The library, date, start and end time, and group size; for a booking longer than the room's
  maximum, whether to book back-to-back blocks.

## Example: a completed Cabot booking

```
First Name: Jane
Last Name: Doe
Email: jdoe@college.harvard.edu
Status: Undergraduate Student
Concentration/Program: Freshman
Year of Graduation: 2030
School/Affiliation: Faculty of Arts and Sciences
I agree to the Terms & Conditions of this booking: ticked
```

## Rules for the agent

- Never log in or enter a password: none is needed.
- Submit only what the person asked for, with the details they gave.
- If the form shows a field not listed here, ask the person rather than guess.
- If LibCal refuses a booking (an error instead of "Booking Confirmed"), stop and report it with
  the message shown.
