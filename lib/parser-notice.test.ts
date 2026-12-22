import { afterEach, describe, expect, it, vi } from "vitest";
import { buildStudentNotice } from "./notice";
import { parseDisruptionMessage, validateParseResult } from "./parser";

describe("ClassRescue parser", () => {
  const originalApiKey = process.env.GEMINI_API_KEY;
  const originalModel = process.env.GEMINI_MODEL;

  afterEach(() => {
    vi.restoreAllMocks();
    process.env.GEMINI_API_KEY = originalApiKey;
    process.env.GEMINI_MODEL = originalModel;
  });

  it("normalizes a valid Gemini response to exact data.ts names", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      intent: "teacher_absent",
                      name: "Patil sir",
                      fromPeriod: 11,
                      toPeriod: 12,
                      clarification: null,
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const result = await parseDisruptionMessage("Patil sir won't be there after 11");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      intent: "teacher_absent",
      name: "Patil",
      fromPeriod: 11,
      toPeriod: 12,
      clarification: null,
    });
  });

  it("returns unclear with a short clarification when name is unknown or period is invalid", () => {
    const unknownTeacher = validateParseResult({
      intent: "teacher_absent",
      name: "Sharma",
      fromPeriod: 11,
      toPeriod: 12,
      clarification: null,
    });
    expect(unknownTeacher.intent).toBe("unclear");
    expect(unknownTeacher.name).toBeNull();
    expect(unknownTeacher.clarification).toBe("Which teacher do you mean?");

    const invalidTime = validateParseResult({
      intent: "room_unavailable",
      name: "Lab 2",
      fromPeriod: 15,
      toPeriod: 16,
      clarification: null,
    });
    expect(invalidTime.intent).toBe("unclear");
    expect(invalidTime.clarification).toBeTruthy();
  });

  it("falls back to rule-based parser when Gemini fails or times out", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.GEMINI_MODEL = "gemini-2.5-flash";

    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Request timed out"));

    const teacherResult = await parseDisruptionMessage("Prof Patil is on leave post 11");
    expect(teacherResult).toEqual({
      intent: "teacher_absent",
      name: "Patil",
      fromPeriod: 11,
      toPeriod: 12,
      clarification: null,
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Service Unavailable", { status: 503 })
    );

    const roomResult = await parseDisruptionMessage("Lab 2 PCs down");
    expect(roomResult).toEqual({
      intent: "room_unavailable",
      name: "Lab 2",
      fromPeriod: 10,
      toPeriod: 12,
      clarification: null,
    });
  });
});

describe("ClassRescue student notice writer", () => {
  it("builds a teacher replacement notice under 280 characters", () => {
    const notice = buildStudentNotice({
      className: "SY-B",
      period: 11,
      subject: "DSA",
      status: "resolved",
      replacementKind: "teacher",
      replacementName: "Deshmukh",
      room: "302",
    });

    expect(notice.length).toBeLessThan(280);
    expect(notice).toContain("SY-B");
    expect(notice).toContain("11-12");
    expect(notice).toContain("Deshmukh");
  });

  it("builds a room replacement notice under 280 characters", () => {
    const notice = buildStudentNotice({
      className: "SY-A",
      period: 10,
      subject: "DSA",
      status: "resolved",
      replacementKind: "room",
      replacementName: "Room 303",
    });

    expect(notice.length).toBeLessThan(280);
    expect(notice).toContain("SY-A");
    expect(notice).toContain("10-11");
    expect(notice).toContain("Room 303");
  });

  it("builds an unresolved notice without inventing any name", () => {
    const notice = buildStudentNotice({
      className: "SY-A",
      period: 11,
      subject: "DBMS Lab",
      status: "unresolved",
    });

    expect(notice.length).toBeLessThan(280);
    expect(notice).toContain("SY-A");
    expect(notice).toContain("11-12");
    expect(notice.toLowerCase()).toContain("affected");
    expect(notice.toLowerCase()).toContain("coordinator");
  });
});
