import { FREE_PERIODS, ROOMS, TIMETABLE } from "./data";

export type ParseIntent = "teacher_absent" | "room_unavailable" | "unclear";

export interface ParseResult {
  intent: ParseIntent;
  name: string | null;
  fromPeriod: number | null;
  toPeriod: number | null;
  clarification: string | null;
}

const VALID_PERIODS = [10, 11, 12] as const;
const MIN_PERIOD = 10;
const MAX_PERIOD = 12;

export function getKnownEntities(): {
  teachers: string[];
  rooms: string[];
} {
  const teacherSet = new Set<string>();
  const roomSet = new Set<string>();

  for (const entry of TIMETABLE) {
    teacherSet.add(entry.faculty);
    roomSet.add(entry.room);
  }
  for (const room of ROOMS) {
    roomSet.add(room.id);
  }
  for (const free of FREE_PERIODS) {
    if (free.kind === "faculty") {
      teacherSet.add(free.entity);
    } else {
      const normalized = free.entity.replace(/^Room\s+/i, "").trim();
      roomSet.add(normalized);
    }
  }

  return {
    teachers: Array.from(teacherSet).sort((a, b) => a.localeCompare(b)),
    rooms: Array.from(roomSet).sort((a, b) => a.localeCompare(b)),
  };
}

function normalizeToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/\b(prof\.?|mr\.?|ms\.?|mrs\.?|sir|madam|ma'am)\b/gi, "")
    .replace(/^room\s+/i, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchKnownEntity(
  rawName: string | null | undefined,
  candidates: string[]
): string | null {
  if (!rawName) return null;
  const cleaned = normalizeToken(rawName);
  if (!cleaned) return null;

  for (const candidate of candidates) {
    if (normalizeToken(candidate) === cleaned) {
      return candidate;
    }
  }
  return null;
}

function isValidPeriod(period: unknown): period is number {
  return (
    typeof period === "number" &&
    Number.isInteger(period) &&
    (VALID_PERIODS as readonly number[]).includes(period)
  );
}

export function validateParseResult(raw: Partial<ParseResult>): ParseResult {
  const { teachers, rooms } = getKnownEntities();

  if (raw.intent !== "teacher_absent" && raw.intent !== "room_unavailable") {
    return {
      intent: "unclear",
      name: null,
      fromPeriod: null,
      toPeriod: null,
      clarification:
        raw.clarification?.trim() ||
        "Which teacher is absent or which room is unavailable?",
    };
  }

  const matchedName =
    raw.intent === "teacher_absent"
      ? matchKnownEntity(raw.name, teachers)
      : matchKnownEntity(raw.name, rooms);

  if (!matchedName) {
    return {
      intent: "unclear",
      name: null,
      fromPeriod: null,
      toPeriod: null,
      clarification:
        raw.intent === "teacher_absent"
          ? "Which teacher do you mean?"
          : "Which room or lab is unavailable?",
    };
  }

  if (
    !isValidPeriod(raw.fromPeriod) ||
    !isValidPeriod(raw.toPeriod) ||
    raw.fromPeriod > raw.toPeriod
  ) {
    return {
      intent: "unclear",
      name: null,
      fromPeriod: null,
      toPeriod: null,
      clarification: "Which time period is affected (10-11, 11-12, or 12-1)?",
    };
  }

  return {
    intent: raw.intent,
    name: matchedName,
    fromPeriod: raw.fromPeriod,
    toPeriod: raw.toPeriod,
    clarification: null,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseTimeRangeFallback(message: string): {
  fromPeriod: number | null;
  toPeriod: number | null;
} {
  const lower = message.toLowerCase();

  // "after 11", "post 11", "from 11", "11 onwards"
  const afterMatch = lower.match(
    /\b(?:after|post|from)\s+(\d{1,2})\b|\b(\d{1,2})\s*(?:onwards|onward)\b/
  );
  if (afterMatch) {
    const rawHour = Number.parseInt(afterMatch[1] ?? afterMatch[2] ?? "", 10);
    if (!isValidPeriod(rawHour)) {
      return { fromPeriod: null, toPeriod: null };
    }
    return { fromPeriod: rawHour, toPeriod: MAX_PERIOD };
  }

  // Explicit range like "11-12", "10 to 12", "11-1"
  const rangeMatch = lower.match(/\b(\d{1,2})\s*(?:-|to)\s*(\d{1,2})\b/);
  if (rangeMatch) {
    const start = Number.parseInt(rangeMatch[1], 10);
    const endRaw = Number.parseInt(rangeMatch[2], 10);
    const endStartHour =
      endRaw === 1 ? 12 : endRaw === 12 ? 11 : endRaw === 11 ? 10 : endRaw;

    if (!isValidPeriod(start) || !isValidPeriod(endStartHour)) {
      return { fromPeriod: null, toPeriod: null };
    }
    return {
      fromPeriod: start,
      toPeriod: Math.max(start, endStartHour),
    };
  }

  // Single period like "at 11" or "during 12"
  const singleMatch = lower.match(/\b(?:at|in|for|during)\s+(\d{1,2})\b/);
  if (singleMatch) {
    const hour = Number.parseInt(singleMatch[1], 10);
    if (!isValidPeriod(hour)) {
      return { fromPeriod: null, toPeriod: null };
    }
    return { fromPeriod: hour, toPeriod: hour };
  }

  // No time given -> whole day
  return { fromPeriod: MIN_PERIOD, toPeriod: MAX_PERIOD };
}

export function ruleBasedParse(message: string): ParseResult {
  const { teachers, rooms } = getKnownEntities();
  const trimmed = message.trim();

  if (!trimmed) {
    return {
      intent: "unclear",
      name: null,
      fromPeriod: null,
      toPeriod: null,
      clarification: "Please describe which teacher is absent or which room is unavailable.",
    };
  }

  const matchedTeacher = teachers.find((t) =>
    new RegExp(`\\b${escapeRegex(t)}\\b`, "i").test(trimmed)
  );
  const matchedRoom = rooms.find((r) =>
    new RegExp(`\\b(?:room\\s*)?${escapeRegex(r)}\\b`, "i").test(trimmed)
  );

  const hasAbsenceKeyword =
    /\b(leave|absent|not available|unavailable|won't be there|wont be there|off|away)\b/i.test(
      trimmed
    );
  const hasRoomKeyword =
    /\b(down|unavailable|closed|broken|maintenance|outage|not working|pcs)\b/i.test(
      trimmed
    );

  let intent: ParseIntent = "unclear";
  let name: string | null = null;

  if (matchedRoom && (hasRoomKeyword || !matchedTeacher)) {
    intent = "room_unavailable";
    name = matchedRoom;
  } else if (matchedTeacher && (hasAbsenceKeyword || !matchedRoom)) {
    intent = "teacher_absent";
    name = matchedTeacher;
  }

  if (intent === "unclear" || !name) {
    if (hasRoomKeyword && !matchedRoom) {
      return {
        intent: "unclear",
        name: null,
        fromPeriod: null,
        toPeriod: null,
        clarification: "Which room or lab is unavailable?",
      };
    }
    return {
      intent: "unclear",
      name: null,
      fromPeriod: null,
      toPeriod: null,
      clarification: "Which teacher do you mean?",
    };
  }

  const { fromPeriod, toPeriod } = parseTimeRangeFallback(trimmed);

  return validateParseResult({
    intent,
    name,
    fromPeriod,
    toPeriod,
  });
}

function buildGeminiPrompt(message: string): string {
  const { teachers, rooms } = getKnownEntities();
  return [
    "You are a strict timetable disruption parser for ClassRescue.",
    `Known teachers: ${teachers.join(", ")}.`,
    `Known rooms: ${rooms.join(", ")}.`,
    "Valid period start hours are 10 (10-11), 11 (11-12), and 12 (12-1).",
    "Rules:",
    '- "after 11", "post 11", "from 11", and "won\'t be there after 11" mean fromPeriod = 11, toPeriod = 12 (through end of day).',
    "- Same for other hours: \"after 10\" -> fromPeriod = 10, toPeriod = 12; \"after 12\" -> fromPeriod = 12, toPeriod = 12.",
    "- If no time is mentioned, use the whole day: fromPeriod = 10, toPeriod = 12.",
    '- Resolve honorifics/variants like "Patil sir", "Patil", "Prof Patil" to the exact known teacher name.',
    '- Phrases like "Lab 2 PCs down" mean intent = "room_unavailable", name = "Lab 2".',
    '- Never invent a teacher or room. If the teacher/room is unknown or ambiguous, return intent = "unclear" with one short question in clarification.',
    `User message: ${JSON.stringify(message)}`,
  ].join("\n");
}

export async function parseDisruptionMessage(
  message: string,
  options?: { timeoutMs?: number }
): Promise<ParseResult> {
  const trimmed = message.trim();
  if (!trimmed) {
    return ruleBasedParse(trimmed);
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  if (!apiKey) {
    return ruleBasedParse(trimmed);
  }

  const timeoutMs = options?.timeoutMs ?? 6000;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: buildGeminiPrompt(trimmed) }],
          },
        ],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: {
            type: "OBJECT",
            properties: {
              intent: {
                type: "STRING",
                enum: ["teacher_absent", "room_unavailable", "unclear"],
              },
              name: { type: "STRING", nullable: true },
              fromPeriod: { type: "INTEGER", nullable: true },
              toPeriod: { type: "INTEGER", nullable: true },
              clarification: { type: "STRING", nullable: true },
            },
            required: ["intent", "name", "fromPeriod", "toPeriod", "clarification"],
          },
        },
      }),
    });

    if (!response.ok) {
      return ruleBasedParse(trimmed);
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return ruleBasedParse(trimmed);
    }

    const parsed = JSON.parse(rawText) as Partial<ParseResult>;
    return validateParseResult(parsed);
  } catch {
    return ruleBasedParse(trimmed);
  }
}
