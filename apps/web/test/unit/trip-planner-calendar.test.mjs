import assert from "node:assert/strict";
import test from "node:test";
import { activitiesOverlap, googleAgendaUrl, plannerIcs } from "../../app/utils/trip-planner-calendar.ts";

const activity = {
  id: "museum", title: "Musée, nord", description: "Première ligne\nDeuxième ligne",
  location: "Paris", imageUrl: null, placeId: null, day: 2, position: 0,
  startTime: "10:00", endTime: "11:00", timeZone: "Europe/Paris",
};

test("exports destination time after DST and escapes calendar text", () => {
  const start = "2030-03-30";
  const calendar = plannerIcs(start, [activity]);
  const google = new URL(googleAgendaUrl(start, activity));

  assert.match(calendar, /DTSTART:20300331T080000Z\r\n/);
  assert.ok(calendar.includes("SUMMARY:Musée\\, nord\r\n"));
  assert.ok(calendar.includes("DESCRIPTION:Première ligne\\nDeuxième ligne\r\n"));
  assert.equal(google.searchParams.get("dates"), "20300331T080000Z/20300331T090000Z");
});

test("exports an activity without hours as one all-day event", () => {
  const allDay = { ...activity, startTime: null, endTime: null };
  const calendar = plannerIcs("2030-03-30", [allDay]);

  assert.match(calendar, /DTSTART;VALUE=DATE:20300331\r\nDTEND;VALUE=DATE:20300401/);
});

test("detects overlap across destinations without marking adjacent events", () => {
  const start = "2030-03-30";
  const other = { ...activity, id: "train", timeZone: "UTC", startTime: "08:30", endTime: "09:00" };
  const adjacent = { ...other, startTime: "09:00", endTime: "09:30" };

  assert.equal(activitiesOverlap(start, activity, other), true);
  assert.equal(activitiesOverlap(start, activity, adjacent), false);
});
