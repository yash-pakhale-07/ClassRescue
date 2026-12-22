export interface NoticeChangeInput {
  className: string;
  period: number;
  subject?: string;
  status: "resolved" | "unresolved";
  replacementKind?: "teacher" | "room";
  replacementName?: string;
  room?: string;
}

const MAX_NOTICE_LENGTH = 280;

function formatPeriodRange(period: number): string {
  const end = period === 12 ? 1 : period + 1;
  return `${period}-${end}`;
}

function truncateNotice(text: string): string {
  if (text.length < MAX_NOTICE_LENGTH) {
    return text;
  }
  return `${text.slice(0, MAX_NOTICE_LENGTH - 4).trimEnd()}...`;
}

export function buildStudentNotice(change: NoticeChangeInput): string {
  const timeRange = formatPeriodRange(change.period);
  const subjectPart = change.subject ? ` ${change.subject}` : "";

  if (change.status === "unresolved" || !change.replacementName) {
    return truncateNotice(
      `Notice: ${change.className}${subjectPart} (${timeRange}) is affected today. Coordinator will confirm the arrangement shortly.`
    );
  }

  if (change.replacementKind === "room") {
    return truncateNotice(
      `Notice: ${change.className}${subjectPart} (${timeRange}) has been shifted to ${change.replacementName} today.`
    );
  }

  const roomPart = change.room ? ` in ${change.room}` : "";
  return truncateNotice(
    `Notice: ${change.className}${subjectPart} (${timeRange})${roomPart} will be taken by ${change.replacementName} today.`
  );
}
