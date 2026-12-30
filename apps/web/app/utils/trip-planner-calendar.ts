import type { ITripProjectActivity } from "~/types/interfaces/trip-project-activities";

export function plannerDate(start: string, day: number): string {
  const date = new Date(start + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + day - 1);
  return date.toISOString().slice(0, 10);
}

function instant(date: string, time: string, zone: string): number {
  const wall = Date.parse(`${date}T${time}:00Z`);
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const offsets = [-24, 0, 24].map(h => {
    const sample = wall + h * 3600000;
    return Date.parse(format.format(sample).replace(" ", "T") + ":00Z") - sample;
  });
  const matches = offsets.map(offset => wall - offset)
    .filter(candidate => format.format(candidate) === `${date} ${time}`);
  if (!matches.length) throw new RangeError("Cette heure n’existe pas dans le fuseau de destination.");
  return Math.min(...matches);
}

function utcStamp(value: number) {
  return new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, "");
}

function dates(start: string, activity: ITripProjectActivity) {
  const day = plannerDate(start, activity.day);
  if (!activity.startTime) return {
    allDay: true, start: day.replaceAll("-", ""), end: plannerDate(start, activity.day + 1).replaceAll("-", ""),
  };
  const first = instant(day, activity.startTime, activity.timeZone);
  const last = activity.endTime ? instant(day, activity.endTime, activity.timeZone) : first;
  return { allDay: false, start: utcStamp(first), end: utcStamp(last) };
}

export function googleAgendaUrl(start: string, activity: ITripProjectActivity) {
  const span = dates(start, activity);
  return "https://calendar.google.com/calendar/render?" + new URLSearchParams({
    action: "TEMPLATE", text: activity.title, dates: span.start + "/" + span.end,
    details: activity.description, location: activity.location, ctz: activity.timeZone,
  });
}

export function plannerIcs(start: string, activities: ITripProjectActivity[]) {
  const escape = (value: string) => value.replaceAll("\\", "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[,;]/g, "\\$&");
  const stamp = utcStamp(Date.now());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//TripDex//Trip Planner//FR"];
  for (const activity of activities) {
    const span = dates(start, activity);
    const type = span.allDay ? ";VALUE=DATE" : "";
    lines.push("BEGIN:VEVENT", "UID:" + activity.id + "@tripdex", "DTSTAMP:" + stamp,
      "DTSTART" + type + ":" + span.start,
      ...(span.start === span.end ? [] : ["DTEND" + type + ":" + span.end]), "SUMMARY:" + escape(activity.title),
      "DESCRIPTION:" + escape(activity.description), "LOCATION:" + escape(activity.location), "END:VEVENT");
  }
  const encoder = new TextEncoder();
  return [...lines, "END:VCALENDAR"].map(line => {
    let folded = "", width = 0;
    for (const char of line) {
      const bytes = encoder.encode(char).length;
      if (width + bytes > 75) { folded += "\r\n "; width = 1; }
      folded += char;
      width += bytes;
    }
    return folded;
  }).join("\r\n") + "\r\n";
}

export function activitiesOverlap(start: string | null, a: ITripProjectActivity, b: ITripProjectActivity): boolean {
  if (a.id === b.id || !a.startTime || !a.endTime || !b.startTime || !b.endTime) return false;
  if (!start) return a.day === b.day && a.timeZone === b.timeZone && a.startTime < b.endTime && b.startTime < a.endTime;
  try {
    const dayA = plannerDate(start, a.day);
    const dayB = plannerDate(start, b.day);
    return instant(dayA, a.startTime, a.timeZone) < instant(dayB, b.endTime, b.timeZone)
      && instant(dayB, b.startTime, b.timeZone) < instant(dayA, a.endTime, a.timeZone);
  } catch { return false; }
}
