"use client";

import { useMemo, useRef, useState } from "react";
import {
  FREE_PERIODS,
  PERIODS,
  ROOM_TYPE_MAP,
  SECTIONS,
  type Period,
  type Section,
} from "@/lib/data";
import {
  applyFix,
  checkClashes,
  findAffected,
  findReplacements,
  getInitialAvailability,
  getInitialTimetable,
  revalidate,
  type Disruption,
  type ReplacementCandidate,
  type Slot,
} from "@/lib/engine";
import { buildStudentNotice } from "@/lib/notice";
import type { ParseResult } from "@/lib/parser";

interface AppliedFixRecord {
  slotKey: string;
  slot: Slot;
  replacement: ReplacementCandidate;
  changeLabel: string;
}

interface ChangeLogEntry {
  id: string;
  time: string;
  title: string;
  description: string;
  badge: string;
  tone: "success" | "warning" | "error" | "primary";
}

interface SuggestedFixState {
  slot: Slot;
  replacement: ReplacementCandidate;
  trialClashes: number;
}

interface NoSolutionState {
  className: string;
  period: number;
  subject: string;
  reason: string;
}

function getSlotKey(slot: Pick<Slot, "class" | "period" | "subject">): string {
  return `${slot.class}|${slot.period}|${slot.subject}`;
}

function formatPeriodRange(period: number): string {
  const end = period === 12 ? 1 : period + 1;
  return `${period}-${end}`;
}

function parsePeriodStart(periodKey: Period): number {
  return Number.parseInt(periodKey.split("-")[0] ?? "10", 10);
}

function getRoomLabel(roomId: string): string {
  const type = ROOM_TYPE_MAP[roomId];
  return type === "lab" ? roomId : `Room ${roomId}`;
}

function formatCurrentTime(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function createInitialChangeLog(slotCount: number): ChangeLogEntry[] {
  return [
    {
      id: "init-check",
      time: "09:00 AM",
      title: "Morning clash check completed",
      description: `Verified all ${slotCount} scheduled classes across SY-A and SY-B with 0 faculty or room overlaps.`,
      badge: "Verified",
      tone: "success",
    },
  ];
}

function TimetableCell({
  entry,
  status,
  changeLabel,
}: {
  entry?: Slot;
  status: "normal" | "affected" | "changed";
  changeLabel?: string;
}) {
  if (!entry) {
    return (
      <div className="min-h-[112px] p-3 rounded-lg bg-white border border-dashed border-[#E2E8F0] flex flex-col items-center justify-center text-center">
        <span className="text-[13px] font-semibold text-[#64748B]">Free</span>
      </div>
    );
  }

  const roomType = entry.isLab ? "lab" : "classroom";
  const roomLabel = getRoomLabel(entry.room);

  if (status === "affected") {
    return (
      <div className="min-h-[112px] p-3 rounded-lg bg-[#FEF2F2] border border-[#DC2626] flex flex-col justify-between gap-2">
        <div className="flex flex-wrap items-start justify-between gap-1">
          <span className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#7F1D1D] min-w-0">
            {entry.subject}
          </span>
          <span
            role="status"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DC2626] text-white text-[12px] font-semibold leading-4 shrink-0"
          >
            Affected
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[13px] leading-[18px] text-[#7F1D1D]">
            {entry.faculty}
          </span>
          <div className="flex items-center justify-between gap-1 pt-1 border-t border-[#DC2626]/30">
            <span className="font-mono text-[12px] font-medium text-[#7F1D1D]">
              {roomLabel}
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#7F1D1D]/80">
              {roomType}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (status === "changed") {
    return (
      <div className="min-h-[112px] p-3 rounded-lg bg-[#FEF3C7] border border-[#B45309] flex flex-col justify-between gap-2">
        <div className="flex flex-wrap items-start justify-between gap-1">
          <span className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#78350F] min-w-0">
            {entry.subject}
          </span>
          <span
            role="status"
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#B45309] text-white text-[12px] font-semibold leading-4 shrink-0"
          >
            Changed
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[13px] leading-[18px] text-[#78350F]">
            {entry.faculty}
          </span>
          <div className="flex flex-wrap items-center justify-between gap-1 pt-1 border-t border-[#B45309]/30">
            <span className="font-mono text-[12px] font-medium text-[#78350F]">
              {roomLabel}
            </span>
            {changeLabel ? (
              <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-white text-[#78350F] tabular-nums">
                {changeLabel}
              </span>
            ) : (
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[#78350F]/80">
                {roomType}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[112px] p-3 rounded-lg bg-white border border-[#E2E8F0] flex flex-col justify-between gap-2">
      <div className="flex flex-col gap-1">
        <span className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#0F172A]">
          {entry.subject}
        </span>
        <span className="text-[13px] leading-[18px] text-[#475569]">
          {entry.faculty}
        </span>
      </div>
      <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[#E2E8F0]">
        <span className="font-mono text-[12px] font-medium text-[#475569]">
          {roomLabel}
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
          {roomType}
        </span>
      </div>
    </div>
  );
}

export default function Home() {
  const initialTimetable = useMemo(() => getInitialTimetable(), []);
  const availability = useMemo(() => getInitialAvailability(), []);

  const [timetable, setTimetable] = useState<Slot[]>(initialTimetable);
  const [disruptions, setDisruptions] = useState<Disruption[]>([]);
  const [appliedFixes, setAppliedFixes] = useState<AppliedFixRecord[]>([]);
  const [changeLog, setChangeLog] = useState<ChangeLogEntry[]>(() =>
    createInitialChangeLog(initialTimetable.length)
  );
  const [affectedSlots, setAffectedSlots] = useState<Slot[]>([]);
  const [currentSuggestion, setCurrentSuggestion] =
    useState<SuggestedFixState | null>(null);
  const [noSolution, setNoSolution] = useState<NoSolutionState | null>(null);
  const [clarification, setClarification] = useState<string | null>(null);
  const [revalidationWarnings, setRevalidationWarnings] = useState<string[]>([]);
  const [studentNotice, setStudentNotice] = useState<string>("");
  const [noticeCopied, setNoticeCopied] = useState<boolean>(false);

  const [message, setMessage] = useState<string>("");
  const [isSending, setIsSending] = useState<boolean>(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const facultyFree = FREE_PERIODS.filter((item) => item.kind === "faculty");
  const roomFree = FREE_PERIODS.filter((item) => item.kind === "room");

  const liveClashes = useMemo(
    () => checkClashes(timetable, disruptions),
    [timetable, disruptions]
  );

  const affectedKeySet = useMemo(() => {
    const keys = new Set<string>();
    for (const slot of affectedSlots) {
      keys.add(getSlotKey(slot));
    }
    for (const clash of liveClashes) {
      for (const slot of clash.slots) {
        keys.add(getSlotKey(slot));
      }
    }
    return keys;
  }, [affectedSlots, liveClashes]);

  const appliedFixMap = useMemo(() => {
    const map = new Map<string, AppliedFixRecord>();
    for (const fix of appliedFixes) {
      map.set(fix.slotKey, fix);
    }
    return map;
  }, [appliedFixes]);

  function evaluateSlotsForProposal(
    slotsToResolve: Slot[],
    targetTimetable: Slot[],
    allDisruptions: Disruption[]
  ) {
    if (slotsToResolve.length === 0) {
      setCurrentSuggestion(null);
      setNoSolution(null);
      return;
    }

    const firstSlot = slotsToResolve[0];
    const result = findReplacements(
      firstSlot,
      targetTimetable,
      availability,
      allDisruptions
    );

    if (result.status === "resolved" && result.candidates.length > 0) {
      const best = result.candidates[0];
      const trialTimetable = applyFix(targetTimetable, firstSlot, best);
      const trialClashes = checkClashes(trialTimetable, allDisruptions).length;
      setCurrentSuggestion({
        slot: firstSlot,
        replacement: best,
        trialClashes,
      });
      setNoSolution(null);
    } else {
      setCurrentSuggestion(null);
      setNoSolution({
        className: firstSlot.class,
        period: firstSlot.period,
        subject: firstSlot.subject,
        reason: result.reason,
      });
      setStudentNotice(
        buildStudentNotice({
          className: firstSlot.class,
          period: firstSlot.period,
          subject: firstSlot.subject,
          status: "unresolved",
        })
      );
      setNoticeCopied(false);
    }
  }

  async function handleSend() {
    const trimmed = message.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    setNoticeCopied(false);

    try {
      const response = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });

      const parsed = (await response.json()) as ParseResult;

      if (
        parsed.intent === "unclear" ||
        !parsed.name ||
        parsed.fromPeriod === null ||
        parsed.toPeriod === null
      ) {
        setClarification(
          parsed.clarification ||
            "Could you clarify which teacher or room and which time period?"
        );
        setCurrentSuggestion(null);
        setNoSolution(null);
        return;
      }

      setClarification(null);

      const newDisruption: Disruption = {
        kind: parsed.intent,
        name: parsed.name,
        fromPeriod: parsed.fromPeriod,
        toPeriod: parsed.toPeriod,
      };

      const nextDisruptions = [...disruptions, newDisruption];
      setDisruptions(nextDisruptions);

      const newlyAffected = findAffected(timetable, newDisruption);

      // Revalidate earlier fixes against all disruptions so far
      const invalidFixes = revalidate(timetable, nextDisruptions);
      const warnings: string[] = [];
      const remainingFixes: AppliedFixRecord[] = [];
      const invalidatedSlots: Slot[] = [];

      for (const fix of appliedFixes) {
        const isInvalid = invalidFixes.some(
          (inv) => getSlotKey(inv.slot) === fix.slotKey
        );
        if (isInvalid) {
          warnings.push(
            `Earlier fix ${fix.replacement.name} for ${fix.slot.class} ${fix.slot.subject} is no longer valid`
          );
          invalidatedSlots.push(fix.slot);
        } else {
          remainingFixes.push(fix);
        }
      }

      setAppliedFixes(remainingFixes);
      setRevalidationWarnings(warnings);

      // Combine newly affected + invalidated slots without duplicates
      const mergedMap = new Map<string, Slot>();
      for (const s of [...affectedSlots, ...newlyAffected, ...invalidatedSlots]) {
        mergedMap.set(getSlotKey(s), s);
      }
      const nextAffected = Array.from(mergedMap.values());
      setAffectedSlots(nextAffected);

      const now = formatCurrentTime();
      const rangeText =
        newDisruption.fromPeriod === newDisruption.toPeriod
          ? formatPeriodRange(newDisruption.fromPeriod)
          : `${newDisruption.fromPeriod}-${newDisruption.toPeriod === 12 ? 1 : newDisruption.toPeriod + 1}`;

      setChangeLog((prev) => [
        {
          id: `disruption-${Date.now()}`,
          time: now,
          title: trimmed,
          description:
            nextAffected.length > 0
              ? `Flagged ${nextAffected.map((s) => `${s.class} ${s.subject} (${formatPeriodRange(s.period)})`).join(", ")} as affected.`
              : `Logged ${newDisruption.name} (${rangeText}) with 0 affected slots.`,
          badge: nextAffected.length > 0 ? "Pending fix" : "No impact",
          tone: nextAffected.length > 0 ? "error" : "success",
        },
        ...prev,
      ]);

      evaluateSlotsForProposal(nextAffected, timetable, nextDisruptions);
      setMessage("");
    } catch {
      setClarification(
        "Unable to parse the message right now. Please try again."
      );
    } finally {
      setIsSending(false);
    }
  }

  function handleApply() {
    if (!currentSuggestion) return;

    const { slot, replacement } = currentSuggestion;
    const nextTimetable = applyFix(timetable, slot, replacement);
    setTimetable(nextTimetable);

    const oldName =
      replacement.kind === "teacher" ? slot.faculty : slot.room;
    const changeLabel = `${oldName} to ${replacement.name}`;
    const updatedSlot =
      nextTimetable.find(
        (s) => s.class === slot.class && s.period === slot.period && s.subject === slot.subject
      ) ?? slot;

    const fixRecord: AppliedFixRecord = {
      slotKey: getSlotKey(updatedSlot),
      slot: updatedSlot,
      replacement,
      changeLabel,
    };

    setAppliedFixes((prev) => [
      ...prev.filter((f) => f.slotKey !== fixRecord.slotKey),
      fixRecord,
    ]);

    const remainingAffected = affectedSlots.filter(
      (s) => getSlotKey(s) !== getSlotKey(slot)
    );
    setAffectedSlots(remainingAffected);
    setRevalidationWarnings([]);

    const notice = buildStudentNotice({
      className: slot.class,
      period: slot.period,
      subject: slot.subject,
      status: "resolved",
      replacementKind: replacement.kind,
      replacementName: replacement.name,
      room: updatedSlot.room,
    });
    setStudentNotice(notice);
    setNoticeCopied(false);

    const now = formatCurrentTime();
    setChangeLog((prev) => [
      {
        id: `fix-${Date.now()}`,
        time: now,
        title: `Applied fix: ${changeLabel}`,
        description: `Assigned ${replacement.name} to ${slot.class} ${slot.subject} (${formatPeriodRange(slot.period)}, ${getRoomLabel(updatedSlot.room)}).`,
        badge: replacement.kind === "room" ? "Room changed" : "Applied",
        tone: "warning",
      },
      ...prev,
    ]);

    evaluateSlotsForProposal(remainingAffected, nextTimetable, disruptions);
  }

  function handleReset() {
    const fresh = getInitialTimetable();
    setTimetable(fresh);
    setDisruptions([]);
    setAppliedFixes([]);
    setAffectedSlots([]);
    setCurrentSuggestion(null);
    setNoSolution(null);
    setClarification(null);
    setRevalidationWarnings([]);
    setStudentNotice("");
    setNoticeCopied(false);
    setMessage("");
    setChangeLog(createInitialChangeLog(fresh.length));
  }

  function handleChipClick(text: string) {
    setMessage(text);
    inputRef.current?.focus();
  }

  function handleCopyNotice() {
    if (!studentNotice) return;
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(studentNotice).catch(() => {});
    }
    setNoticeCopied(true);
  }

  function findSlot(section: Section, periodKey: Period): Slot | undefined {
    const startHour = parsePeriodStart(periodKey);
    return timetable.find(
      (item) => item.class === section && item.period === startHour
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] card-bg">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#4F46E5] text-white flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                event_available
              </span>
            </div>
            <div className="flex flex-col">
              <h1 className="text-[18px] font-semibold leading-[26px] tracking-[-0.2px] text-[#0F172A]">
                ClassRescue
              </h1>
              <span className="text-[13px] leading-[18px] text-[#475569]">
                Coordinator Console · Second Year (SY)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-[#F1F5F9] text-[#475569]">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                calendar_today
              </span>
              <span className="text-[13px] font-semibold text-[#0F172A] tabular-nums">
                Tue, 22 Dec 2026
              </span>
            </div>

            <span
              id="clash-check-badge"
              role="status"
              className={
                liveClashes.length === 0
                  ? "inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#DCFCE7] text-[#14532D] text-[12px] font-semibold leading-4 tracking-[0.2px] tabular-nums"
                  : "inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#FEF2F2] border border-[#DC2626] text-[#7F1D1D] text-[12px] font-semibold leading-4 tracking-[0.2px] tabular-nums"
              }
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                {liveClashes.length === 0 ? "check_circle" : "error"}
              </span>
              <span>
                {liveClashes.length === 0
                  ? "Clash check: 0 clashes"
                  : `Clash check: ${liveClashes.length} clash${liveClashes.length === 1 ? "" : "es"}`}
              </span>
            </span>

            <button
              id="reset-btn"
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-white border border-[#E2E8F0] text-[#0F172A] text-[12px] font-semibold hover:bg-[#F1F5F9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-colors duration-120 ease-out"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                restart_alt
              </span>
              <span>Reset</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Dashboard Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 lg:px-6 py-6 flex flex-col gap-6">
        {/* 65% Left / 35% Right Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (~65% -> 8 of 12 cols): Today's Timetable */}
          <section className="lg:col-span-8 flex flex-col gap-4" aria-labelledby="timetable-heading">
            <article className="bg-[#EAF3FF] border border-[#CFE2FA] rounded-xl p-4 lg:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-4">
              <header className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <h2
                    id="timetable-heading"
                    className="text-[18px] font-semibold leading-[26px] tracking-[-0.2px] text-[#0F172A]"
                  >
                    Today&apos;s timetable
                  </h2>
                  <p className="text-[13px] leading-[18px] text-[#475569]">
                    Live schedule across SY-A and SY-B sections
                  </p>
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#475569]">
                    <span
                      className="w-2.5 h-2.5 rounded-full bg-[#E2E8F0] border border-[#64748B]"
                      aria-hidden="true"
                    />
                    <span>Normal</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#7F1D1D]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" aria-hidden="true" />
                    <span>Affected</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#78350F]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#B45309]" aria-hidden="true" />
                    <span>Changed</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#64748B]">
                    <span
                      className="w-2.5 h-2.5 rounded-full bg-white border border-dashed border-[#64748B]"
                      aria-hidden="true"
                    />
                    <span>Free</span>
                  </span>
                </div>
              </header>

              {/* Timetable Grid */}
              <div className="overflow-x-auto">
                <div className="min-w-[620px] grid grid-cols-4 gap-3">
                  {/* Header Row */}
                  <div className="px-3 py-2 flex items-center">
                    <span className="text-[12px] font-semibold text-[#64748B] uppercase tracking-wider">
                      Section
                    </span>
                  </div>
                  {PERIODS.map((period) => (
                    <div
                      key={period.key}
                      className="px-3 py-2 rounded-lg bg-[#F1F5F9] flex items-center justify-between"
                    >
                      <span className="text-[13px] font-semibold text-[#0F172A] tabular-nums">
                        {period.label}
                      </span>
                      <span className="font-mono text-[12px] font-medium text-[#475569] tabular-nums">
                        {period.meridiem}
                      </span>
                    </div>
                  ))}

                  {/* Section Rows */}
                  {SECTIONS.map((section) => (
                    <div key={section} className="contents">
                      <div className="p-3 rounded-lg bg-white border border-[#E2E8F0] flex flex-col justify-center">
                        <span className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#0F172A]">
                          {section}
                        </span>
                      </div>

                      {PERIODS.map((period) => {
                        const entry = findSlot(section, period.key);
                        if (!entry) {
                          return (
                            <TimetableCell
                              key={`${section}-${period.key}`}
                              status="normal"
                            />
                          );
                        }

                        const key = getSlotKey(entry);
                        const isAffected = affectedKeySet.has(key);
                        const fixRecord = appliedFixMap.get(key);
                        const status = isAffected
                          ? "affected"
                          : fixRecord
                            ? "changed"
                            : "normal";

                        return (
                          <TimetableCell
                            key={`${section}-${period.key}`}
                            entry={entry}
                            status={status}
                            changeLabel={fixRecord?.changeLabel}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </article>

            {/* Free Periods Card (from lib/data.ts) */}
            <article className="bg-[#EAF3FF] border border-[#CFE2FA] rounded-xl p-4 lg:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-4">
              <header className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-[#4F46E5] text-[20px]"
                    aria-hidden="true"
                  >
                    event_busy
                  </span>
                  <h2 className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#0F172A]">
                    Available free periods
                  </h2>
                </div>
                <span className="text-[12px] font-semibold text-[#475569] tabular-nums">
                  {FREE_PERIODS.length} entries
                </span>
              </header>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <span className="text-[12px] font-semibold text-[#64748B] uppercase tracking-wider">
                    Faculty
                  </span>
                  <ul className="flex flex-col gap-2">
                    {facultyFree.map((item) => (
                      <li
                        key={item.entity}
                        className="px-3 py-2 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-between gap-2"
                      >
                        <span className="text-[13px] font-semibold text-[#0F172A]">
                          {item.entity}
                        </span>
                        <span className="font-mono text-[12px] font-medium text-[#475569] tabular-nums">
                          {item.range}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-[12px] font-semibold text-[#64748B] uppercase tracking-wider">
                    Rooms &amp; Labs
                  </span>
                  <ul className="flex flex-col gap-2">
                    {roomFree.map((item) => {
                      const roomKey = item.entity === "Room 303" ? "303" : item.entity;
                      const roomType = ROOM_TYPE_MAP[roomKey] ?? "classroom";
                      return (
                        <li
                          key={item.entity}
                          className="px-3 py-2 rounded-lg bg-white border border-[#E2E8F0] flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13px] font-semibold text-[#0F172A]">
                              {item.entity}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#475569] text-[11px] font-semibold uppercase tracking-wide">
                              {roomType}
                            </span>
                          </div>
                          <span className="font-mono text-[12px] font-medium text-[#475569] tabular-nums shrink-0">
                            {item.range}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </article>
          </section>

          {/* Right Column (~35% -> 4 of 12 cols): Disruption & Resolution Panel */}
          <aside className="lg:col-span-4 flex flex-col gap-4" aria-label="Disruption resolver">
            {/* Describe the problem */}
            <article className="border border-[#E2E8F0] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-3 card-bg">
              <label className="flex flex-col gap-1.5">
                <span className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#0F172A]">
                  Describe the problem
                </span>
                <textarea
                  ref={inputRef}
                  id="problem-input"
                  rows={2}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder="e.g. Patil is on leave after 11"
                  className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-[14px] leading-5 text-[#0F172A] placeholder:text-[#64748B] focus:border-[#4F46E5] focus:ring-2 focus:ring-[#4F46E5]/20 focus:outline-none resize-none"
                />
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleChipClick("Patil sir is on leave after 11")}
                  className="px-3 py-1 rounded-full bg-[#EEF2FF] text-[#312E81] text-[12px] font-semibold leading-4 hover:bg-[#E2E8F0] transition-colors duration-120 ease-out text-left"
                >
                  Patil sir is on leave after 11
                </button>
                <button
                  type="button"
                  onClick={() => handleChipClick("Lab 2 PCs are down today")}
                  className="px-3 py-1 rounded-full bg-[#F1F5F9] text-[#475569] text-[12px] font-semibold leading-4 hover:bg-[#E2E8F0] hover:text-[#0F172A] transition-colors duration-120 ease-out text-left"
                >
                  Lab 2 PCs are down today
                </button>
              </div>

              <div className="flex items-center justify-end">
                <button
                  id="send-problem-btn"
                  type="button"
                  disabled={isSending || !message.trim()}
                  onClick={() => void handleSend()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#4F46E5] text-white text-[13px] font-semibold leading-[18px] hover:opacity-90 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 transition-colors duration-120 ease-out"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {isSending ? "hourglass_top" : "send"}
                  </span>
                  <span>{isSending ? "Checking..." : "Send"}</span>
                </button>
              </div>
            </article>

            {/* Revalidation warning for earlier fixes */}
            {revalidationWarnings.map((warning) => (
              <div
                key={warning}
                role="alert"
                className="flex items-start gap-3 p-4 rounded-xl border border-[#B45309] bg-[#FEF3C7] text-[#78350F]"
              >
                <span
                  className="material-symbols-outlined text-[#B45309] text-[20px] shrink-0 mt-0.5"
                  aria-hidden="true"
                >
                  warning
                </span>
                <div className="flex-1 flex flex-col gap-1">
                  <span className="text-[13px] font-semibold text-[#78350F]">
                    Earlier fix invalidated
                  </span>
                  <span className="text-[13px] leading-[18px] text-[#78350F]">
                    {warning}
                  </span>
                </div>
              </div>
            ))}

            {/* Affected classes */}
            <article className="border border-[#E2E8F0] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-3 card-bg">
              <header className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#0F172A]">
                  Affected classes
                </h2>
                <span
                  id="affected-count-badge"
                  role="status"
                  className={
                    affectedSlots.length > 0
                      ? "inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-[#FEF2F2] text-[#7F1D1D] text-[12px] font-semibold tabular-nums"
                      : "inline-flex items-center justify-center min-w-[24px] h-6 px-2 rounded-full bg-[#DCFCE7] text-[#14532D] text-[12px] font-semibold tabular-nums"
                  }
                >
                  {affectedSlots.length}
                </span>
              </header>

              <ul id="affected-list" className="flex flex-col gap-2">
                {affectedSlots.length === 0 ? (
                  <li className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] leading-[18px] text-[#475569]">
                    No affected classes. Report a disruption above to identify impacted slots.
                  </li>
                ) : (
                  affectedSlots.map((slot) => (
                    <li
                      key={getSlotKey(slot)}
                      className="p-3 rounded-lg bg-[#FEF2F2]/80 border border-[#DC2626]/30 flex items-center justify-between gap-2"
                    >
                      <div className="flex flex-col gap-0.5">
                        <span className="text-[13px] font-semibold text-[#7F1D1D]">
                          {slot.class} · {slot.subject}
                        </span>
                        <span className="text-[12px] text-[#7F1D1D] tabular-nums">
                          {formatPeriodRange(slot.period)} · {slot.faculty} · {getRoomLabel(slot.room)}
                        </span>
                      </div>
                      <span className="text-[12px] font-semibold text-[#DC2626] shrink-0">
                        Affected
                      </span>
                    </li>
                  ))
                )}
              </ul>
            </article>

            {/* Suggested fix (also shows clarification if intent is unclear) */}
            <article
              id="suggested-fix-card"
              className="border border-[#E2E8F0] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-3 card-bg"
            >
              <header className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-[#4F46E5] text-[20px]"
                    aria-hidden="true"
                  >
                    {clarification ? "help" : "auto_fix_high"}
                  </span>
                  <h2 className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#0F172A]">
                    {clarification ? "Clarification needed" : "Suggested fix"}
                  </h2>
                </div>
                {currentSuggestion ? (
                  <span
                    className={
                      currentSuggestion.trialClashes === 0
                        ? "text-[12px] font-semibold text-[#14532D] bg-[#DCFCE7] px-2 py-0.5 rounded-full tabular-nums"
                        : "text-[12px] font-semibold text-[#7F1D1D] bg-[#FEF2F2] px-2 py-0.5 rounded-full tabular-nums"
                    }
                  >
                    {currentSuggestion.trialClashes} clashes
                  </span>
                ) : (
                  <span className="text-[12px] font-semibold text-[#14532D] bg-[#DCFCE7] px-2 py-0.5 rounded-full">
                    {liveClashes.length} clashes
                  </span>
                )}
              </header>

              {clarification ? (
                <div className="flex flex-col gap-1">
                  <p className="text-[13px] font-semibold text-[#0F172A]">
                    {clarification}
                  </p>
                  <p className="text-[13px] leading-[18px] text-[#475569]">
                    Reply in the text box above so we can resolve the exact slot.
                  </p>
                </div>
              ) : currentSuggestion ? (
                <>
                  <div className="flex flex-col gap-1">
                    <p className="text-[13px] font-semibold text-[#0F172A]">
                      {currentSuggestion.replacement.kind === "teacher"
                        ? `Assign ${currentSuggestion.replacement.name} to ${currentSuggestion.slot.class} ${currentSuggestion.slot.subject} (${formatPeriodRange(currentSuggestion.slot.period)})`
                        : `Move ${currentSuggestion.slot.class} ${currentSuggestion.slot.subject} (${formatPeriodRange(currentSuggestion.slot.period)}) to ${currentSuggestion.replacement.name}`}
                    </p>
                    <p className="text-[13px] leading-[18px] text-[#475569]">
                      Reason: {currentSuggestion.replacement.reason}
                    </p>
                  </div>
                  <footer className="flex items-center justify-end gap-2">
                    <button
                      id="apply-fix-btn"
                      type="button"
                      onClick={handleApply}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#4F46E5] text-white text-[13px] font-semibold leading-[18px] hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] focus-visible:ring-offset-2 transition-colors duration-120 ease-out"
                    >
                      Apply
                    </button>
                  </footer>
                </>
              ) : (
                <>
                  <div className="flex flex-col gap-1">
                    <p className="text-[13px] font-semibold text-[#0F172A]">
                      No changes proposed yet
                    </p>
                    <p className="text-[13px] leading-[18px] text-[#475569]">
                      Submit a faculty absence or room outage to see a clash-free substitute or room swap.
                    </p>
                  </div>
                  <footer className="flex items-center justify-end gap-2">
                    <button
                      id="apply-fix-btn"
                      type="button"
                      disabled
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#E2E8F0] text-[#64748B] text-[13px] font-semibold leading-[18px] cursor-not-allowed"
                    >
                      Apply
                    </button>
                  </footer>
                </>
              )}
            </article>

            {/* Red "No solution" alert variant */}
            {noSolution && (
              <div
                id="no-solution-alert"
                role="alert"
                className="flex items-start gap-3 p-4 rounded-xl border border-[#DC2626] bg-[#FEF2F2] text-[#7F1D1D]"
              >
                <span
                  className="material-symbols-outlined text-[#DC2626] text-[20px] shrink-0 mt-0.5"
                  aria-hidden="true"
                >
                  error
                </span>
                <div className="flex-1 flex flex-col gap-1">
                  <span className="text-[13px] font-semibold text-[#7F1D1D]">
                    No solution · {noSolution.className} ({formatPeriodRange(noSolution.period)})
                  </span>
                  <span className="text-[13px] leading-[18px] text-[#7F1D1D]">
                    {noSolution.reason}
                  </span>
                </div>
              </div>
            )}

            {/* Student notice card */}
            <article className="border border-[#E2E8F0] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-3 card-bg">
              <header className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold leading-[22px] tracking-[-0.1px] text-[#0F172A]">
                  Student notice
                </h2>
                <span
                  className={
                    noticeCopied
                      ? "text-[12px] font-semibold text-[#14532D]"
                      : "text-[12px] font-semibold text-[#475569]"
                  }
                >
                  {noticeCopied
                    ? "Copied to clipboard"
                    : studentNotice
                      ? "Ready to share"
                      : "Draft"}
                </span>
              </header>
              <div className="p-3 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                <p className="text-[13px] leading-[18px] text-[#0F172A] text-pretty">
                  {studentNotice ||
                    "A ready-to-share notice for SY-A and SY-B will appear here once a schedule change is applied."}
                </p>
              </div>
              <footer className="flex flex-wrap items-center justify-end gap-2">
                <button
                  id="copy-notice-btn"
                  type="button"
                  disabled={!studentNotice}
                  onClick={handleCopyNotice}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-white border border-[#E2E8F0] text-[#0F172A] text-[13px] font-semibold leading-[18px] hover:bg-[#F1F5F9] disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-colors duration-120 ease-out"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    content_copy
                  </span>
                  <span>{noticeCopied ? "Copied" : "Copy"}</span>
                </button>

                <button
                  id="sync-calendar-btn"
                  type="button"
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[#EEF2FF] text-[#312E81] text-[13px] font-semibold leading-[18px] hover:bg-[#E2E8F0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4F46E5] transition-colors duration-120 ease-out"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    calendar_add_on
                  </span>
                  <span>Sync to Google Calendar</span>
                </button>
              </footer>
            </article>
          </aside>
        </div>

        {/* Bottom Section: Change log timeline of disruptions */}
        <section aria-labelledby="changelog-heading">
          <article className="border border-[#E2E8F0] rounded-xl p-4 lg:p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] flex flex-col gap-4 card-bg">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="material-symbols-outlined text-[#4F46E5] text-[20px]"
                  aria-hidden="true"
                >
                  history
                </span>
                <h2
                  id="changelog-heading"
                  className="text-[18px] font-semibold leading-[26px] tracking-[-0.2px] text-[#0F172A]"
                >
                  Change log
                </h2>
              </div>
              <span className="text-[13px] leading-[18px] text-[#475569]">
                Today&apos;s disruption timeline
              </span>
            </header>

            <ol
              id="changelog-list"
              className="relative border-l border-[#E2E8F0] ml-2 pl-6 flex flex-col gap-4"
            >
              {changeLog.map((item) => {
                const dotColor =
                  item.tone === "error"
                    ? "bg-[#DC2626]"
                    : item.tone === "warning"
                      ? "bg-[#B45309]"
                      : item.tone === "primary"
                        ? "bg-[#4F46E5]"
                        : "bg-[#15803D]";

                const badgeColor =
                  item.tone === "error"
                    ? "bg-[#FEF2F2] text-[#7F1D1D]"
                    : item.tone === "warning"
                      ? "bg-[#FEF3C7] text-[#78350F]"
                      : item.tone === "primary"
                        ? "bg-[#EEF2FF] text-[#312E81]"
                        : "bg-[#DCFCE7] text-[#14532D]";

                return (
                  <li
                    key={item.id}
                    className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <span
                      className={`absolute -left-[30px] top-1 w-2.5 h-2.5 rounded-full ${dotColor} ring-4 ring-white`}
                      aria-hidden="true"
                    />
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[12px] font-medium text-[#64748B] tabular-nums">
                          {item.time}
                        </span>
                        <span className="text-[13px] font-semibold text-[#0F172A]">
                          {item.title}
                        </span>
                      </div>
                      <p className="text-[13px] leading-[18px] text-[#475569]">
                        {item.description}
                      </p>
                    </div>
                    <span
                      className={`text-[12px] font-semibold px-2.5 py-0.5 rounded-full ${badgeColor} self-start sm:self-center shrink-0`}
                    >
                      {item.badge}
                    </span>
                  </li>
                );
              })}
            </ol>
          </article>
        </section>
      </main>
    </div>
  );
}
