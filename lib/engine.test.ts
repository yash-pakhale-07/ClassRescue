import { describe, expect, it } from "vitest";
import {
  applyFix,
  checkClashes,
  findAffected,
  findReplacements,
  getInitialAvailability,
  getInitialTimetable,
  revalidate,
  type Disruption,
} from "./engine";

describe("ClassRescue rule engine", () => {
  it("Patil absent from 11 affects only SY-B DSA at 11-12 and finds Deshmukh or Joshi with a reason", () => {
    const timetable = getInitialTimetable();
    const availability = getInitialAvailability();
    const patilAbsent: Disruption = {
      kind: "teacher_absent",
      name: "Patil",
      fromPeriod: 11,
      toPeriod: 12,
    };

    const affected = findAffected(timetable, patilAbsent);
    expect(affected).toHaveLength(1);
    expect(affected[0].class).toBe("SY-B");
    expect(affected[0].subject).toBe("DSA");
    expect(affected[0].period).toBe(11);

    const result = findReplacements(affected[0], timetable, availability, [
      patilAbsent,
    ]);
    expect(result.status).toBe("resolved");
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(["Deshmukh", "Joshi"]).toContain(result.candidates[0].name);
    expect(result.candidates[0].reason.length).toBeGreaterThan(0);
  });

  it("After applying the replacement, checkClashes returns zero clashes", () => {
    const timetable = getInitialTimetable();
    const availability = getInitialAvailability();
    const patilAbsent: Disruption = {
      kind: "teacher_absent",
      name: "Patil",
      fromPeriod: 11,
      toPeriod: 12,
    };

    const [affected] = findAffected(timetable, patilAbsent);
    const result = findReplacements(affected, timetable, availability, [
      patilAbsent,
    ]);
    const replacement = result.candidates[0];

    const updated = applyFix(timetable, affected, replacement);

    // Original timetable must not be mutated
    expect(timetable.find((s) => s.class === "SY-B" && s.period === 11)?.faculty).toBe(
      "Patil"
    );
    expect(updated.find((s) => s.class === "SY-B" && s.period === 11)?.faculty).toBe(
      replacement.name
    );

    const clashes = checkClashes(updated, [patilAbsent]);
    expect(clashes).toHaveLength(0);
  });

  it("Lab 2 unavailable leaves SY-A DBMS Lab at 11-12 unresolved because Lab 1 is free only 12-1", () => {
    const timetable = getInitialTimetable();
    const availability = getInitialAvailability();
    const lab2Down: Disruption = {
      kind: "room_unavailable",
      name: "Lab 2",
      fromPeriod: 11,
      toPeriod: 12,
    };

    const affected = findAffected(timetable, lab2Down);
    expect(affected).toHaveLength(1);
    expect(affected[0].class).toBe("SY-A");
    expect(affected[0].subject).toBe("DBMS Lab");
    expect(affected[0].period).toBe(11);

    const result = findReplacements(affected[0], timetable, availability, [
      lab2Down,
    ]);
    expect(result.status).toBe("unresolved");
    expect(result.className).toBe("SY-A");
    expect(result.period).toBe(11);
    expect(result.candidates).toHaveLength(0);
  });

  it("Revalidates when the replacement from test 1 is later made absent and finds a new replacement", () => {
    const timetable = getInitialTimetable();
    const availability = getInitialAvailability();
    const patilAbsent: Disruption = {
      kind: "teacher_absent",
      name: "Patil",
      fromPeriod: 11,
      toPeriod: 12,
    };

    const [affected] = findAffected(timetable, patilAbsent);
    const firstResult = findReplacements(affected, timetable, availability, [
      patilAbsent,
    ]);
    const firstReplacement = firstResult.candidates[0];
    const updated = applyFix(timetable, affected, firstReplacement);

    const secondAbsent: Disruption = {
      kind: "teacher_absent",
      name: firstReplacement.name,
      fromPeriod: 11,
      toPeriod: 12,
    };
    const allDisruptions = [patilAbsent, secondAbsent];

    const invalid = revalidate(updated, allDisruptions);
    expect(invalid.length).toBeGreaterThan(0);
    expect(invalid[0].slot.class).toBe("SY-B");
    expect(invalid[0].slot.period).toBe(11);
    expect(invalid[0].slot.faculty).toBe(firstReplacement.name);

    const secondResult = findReplacements(
      invalid[0].slot,
      updated,
      availability,
      allDisruptions
    );
    expect(secondResult.status).toBe("resolved");
    expect(secondResult.candidates[0].name).not.toBe(firstReplacement.name);
    expect(["Deshmukh", "Joshi"]).toContain(secondResult.candidates[0].name);
  });
});
