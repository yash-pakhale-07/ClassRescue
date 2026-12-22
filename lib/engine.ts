import { FREE_PERIODS, ROOM_TYPE_MAP, TIMETABLE } from "./data";

export interface Slot {
  period: number;
  class: string;
  subject: string;
  faculty: string;
  room: string;
  isLab: boolean;
}

export interface Availability {
  name: string;
  kind: "teacher" | "room";
  freePeriods: number[];
}

export interface Disruption {
  kind: "teacher_absent" | "room_unavailable";
  name: string;
  fromPeriod: number;
  toPeriod: number;
}

export interface Clash {
  kind:
    | "teacher_overlap"
    | "class_overlap"
    | "room_overlap"
    | "absent_teacher"
    | "unavailable_room"
    | "lab_room_mismatch";
  period: number;
  message: string;
  slots: Slot[];
}

export interface ReplacementCandidate {
  kind: "teacher" | "room";
  name: string;
  reason: string;
}

export interface ReplacementResult {
  status: "resolved" | "unresolved";
  className: string;
  period: number;
  candidates: ReplacementCandidate[];
  reason: string;
}

export interface InvalidatedFix {
  slot: Slot;
  reason: string;
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/^room\s+/i, "");
}

function isSameEntity(a: string, b: string): boolean {
  return normalizeName(a) === normalizeName(b);
}

function parseStartHour(period: string): number {
  const start = Number.parseInt(period.split("-")[0] ?? "", 10);
  return Number.isNaN(start) ? 0 : start;
}

function formatPeriodRange(period: number): string {
  const end = period === 12 ? 1 : period + 1;
  return `${period}-${end}`;
}

export function isLabRoom(roomName: string): boolean {
  const normalized = normalizeName(roomName);
  for (const [id, type] of Object.entries(ROOM_TYPE_MAP)) {
    if (normalizeName(id) === normalized) {
      return type === "lab";
    }
  }
  return /^lab\b/i.test(roomName.trim());
}

export function getInitialTimetable(): Slot[] {
  return TIMETABLE.map((entry) => ({
    period: parseStartHour(entry.period),
    class: entry.className,
    subject: entry.subject,
    faculty: entry.faculty,
    room: entry.room,
    isLab: isLabRoom(entry.room) || /\blab\b/i.test(entry.subject),
  }));
}

export function getInitialAvailability(): Availability[] {
  return FREE_PERIODS.map((item) => ({
    name: item.entity,
    kind: item.kind === "faculty" ? "teacher" : "room",
    freePeriods: item.periods.map(parseStartHour).sort((a, b) => a - b),
  }));
}

function isPeriodDisrupted(
  disruptions: Disruption[],
  kind: Disruption["kind"],
  name: string,
  period: number
): boolean {
  return disruptions.some(
    (d) =>
      d.kind === kind &&
      isSameEntity(d.name, name) &&
      period >= d.fromPeriod &&
      period <= d.toPeriod
  );
}

export function findAffected(timetable: Slot[], disruption: Disruption): Slot[] {
  return timetable.filter((slot) => {
    const inRange =
      slot.period >= disruption.fromPeriod && slot.period <= disruption.toPeriod;
    if (!inRange) return false;
    if (disruption.kind === "teacher_absent") {
      return isSameEntity(slot.faculty, disruption.name);
    }
    return isSameEntity(slot.room, disruption.name);
  });
}

export function checkClashes(
  timetable: Slot[],
  disruptions: Disruption[]
): Clash[] {
  const clashes: Clash[] = [];
  const byPeriod = new Map<number, Slot[]>();

  for (const slot of timetable) {
    const list = byPeriod.get(slot.period) ?? [];
    list.push(slot);
    byPeriod.set(slot.period, list);
  }

  for (const [period, slots] of byPeriod.entries()) {
    const range = formatPeriodRange(period);

    const byTeacher = new Map<string, Slot[]>();
    const byClass = new Map<string, Slot[]>();
    const byRoom = new Map<string, Slot[]>();

    for (const slot of slots) {
      const tKey = normalizeName(slot.faculty);
      byTeacher.set(tKey, [...(byTeacher.get(tKey) ?? []), slot]);

      const cKey = normalizeName(slot.class);
      byClass.set(cKey, [...(byClass.get(cKey) ?? []), slot]);

      const rKey = normalizeName(slot.room);
      byRoom.set(rKey, [...(byRoom.get(rKey) ?? []), slot]);

      if (isPeriodDisrupted(disruptions, "teacher_absent", slot.faculty, period)) {
        clashes.push({
          kind: "absent_teacher",
          period,
          message: `${slot.faculty} is absent during ${range} for ${slot.class} ${slot.subject}.`,
          slots: [slot],
        });
      }

      if (isPeriodDisrupted(disruptions, "room_unavailable", slot.room, period)) {
        clashes.push({
          kind: "unavailable_room",
          period,
          message: `${slot.room} is unavailable during ${range} for ${slot.class} ${slot.subject}.`,
          slots: [slot],
        });
      }

      if (slot.isLab && !isLabRoom(slot.room)) {
        clashes.push({
          kind: "lab_room_mismatch",
          period,
          message: `${slot.class} ${slot.subject} (${range}) requires a lab room, but is assigned to ${slot.room}.`,
          slots: [slot],
        });
      }
    }

    for (const group of byTeacher.values()) {
      if (group.length > 1) {
        clashes.push({
          kind: "teacher_overlap",
          period,
          message: `${group[0].faculty} is assigned to ${group.length} classes during ${range}.`,
          slots: group,
        });
      }
    }

    for (const group of byClass.values()) {
      if (group.length > 1) {
        clashes.push({
          kind: "class_overlap",
          period,
          message: `${group[0].class} has ${group.length} lectures scheduled during ${range}.`,
          slots: group,
        });
      }
    }

    for (const group of byRoom.values()) {
      if (group.length > 1) {
        clashes.push({
          kind: "room_overlap",
          period,
          message: `${group[0].room} is double-booked during ${range}.`,
          slots: group,
        });
      }
    }
  }

  return clashes;
}

export function findReplacements(
  slot: Slot,
  timetable: Slot[],
  availability: Availability[],
  disruptions: Disruption[]
): ReplacementResult {
  const teacherAbsent = isPeriodDisrupted(
    disruptions,
    "teacher_absent",
    slot.faculty,
    slot.period
  );
  const roomUnavailable = isPeriodDisrupted(
    disruptions,
    "room_unavailable",
    slot.room,
    slot.period
  );

  const range = formatPeriodRange(slot.period);
  const targetKind: "teacher" | "room" = roomUnavailable && !teacherAbsent
    ? "room"
    : "teacher";

  const busyInPeriod = timetable.filter(
    (item) => item.period === slot.period && !(item.class === slot.class && item.subject === slot.subject)
  );

  const candidates: ReplacementCandidate[] = [];

  for (const item of availability) {
    if (item.kind !== targetKind) continue;
    if (!item.freePeriods.includes(slot.period)) continue;

    if (targetKind === "teacher") {
      const teachingElsewhere = busyInPeriod.some((s) =>
        isSameEntity(s.faculty, item.name)
      );
      if (teachingElsewhere) continue;
      if (isPeriodDisrupted(disruptions, "teacher_absent", item.name, slot.period)) {
        continue;
      }
      candidates.push({
        kind: "teacher",
        name: item.name,
        reason: `${item.name} is free during ${range}, has no other class, and is available.`,
      });
    } else {
      const occupied = busyInPeriod.some((s) => isSameEntity(s.room, item.name));
      if (occupied) continue;
      if (isPeriodDisrupted(disruptions, "room_unavailable", item.name, slot.period)) {
        continue;
      }
      if (slot.isLab && !isLabRoom(item.name)) continue;
      const roomTypeLabel = isLabRoom(item.name) ? "lab" : "classroom";
      candidates.push({
        kind: "room",
        name: item.name,
        reason: `${item.name} (${roomTypeLabel}) is free during ${range} and matches the room requirement.`,
      });
    }
  }

  candidates.sort((a, b) => a.name.localeCompare(b.name));

  if (candidates.length === 0) {
    return {
      status: "unresolved",
      className: slot.class,
      period: slot.period,
      candidates: [],
      reason:
        targetKind === "room"
          ? `No available ${slot.isLab ? "lab" : "room"} found for ${slot.class} at ${range}.`
          : `No available teacher found for ${slot.class} at ${range}.`,
    };
  }

  return {
    status: "resolved",
    className: slot.class,
    period: slot.period,
    candidates,
    reason: candidates[0].reason,
  };
}

export function applyFix(
  timetable: Slot[],
  slot: Slot,
  replacement: ReplacementCandidate
): Slot[] {
  return timetable.map((entry) => {
    const matches =
      entry.period === slot.period &&
      entry.class === slot.class &&
      entry.subject === slot.subject &&
      isSameEntity(entry.faculty, slot.faculty) &&
      isSameEntity(entry.room, slot.room);

    if (!matches) {
      return { ...entry };
    }

    if (replacement.kind === "teacher") {
      return {
        ...entry,
        faculty: replacement.name,
      };
    }

    return {
      ...entry,
      room: replacement.name,
    };
  });
}

export function revalidate(
  timetable: Slot[],
  disruptions: Disruption[]
): InvalidatedFix[] {
  const clashes = checkClashes(timetable, disruptions);
  const seen = new Set<string>();
  const invalid: InvalidatedFix[] = [];

  for (const clash of clashes) {
    for (const slot of clash.slots) {
      const key = `${slot.period}|${slot.class}|${slot.subject}|${slot.faculty}|${slot.room}|${clash.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      invalid.push({
        slot,
        reason: clash.message,
      });
    }
  }

  return invalid;
}
