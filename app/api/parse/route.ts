import { NextResponse } from "next/server";
import { parseDisruptionMessage } from "@/lib/parser";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { message?: unknown };
    const message = typeof body?.message === "string" ? body.message : "";

    const result = await parseDisruptionMessage(message);
    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      {
        intent: "unclear",
        name: null,
        fromPeriod: null,
        toPeriod: null,
        clarification: "Invalid request body. Please send { message }.",
      },
      { status: 400 }
    );
  }
}
