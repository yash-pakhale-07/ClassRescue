export type Period = "10-11" | "11-12" | "12-1";
export type Section = "SY-A" | "SY-B";
export type RoomType = "lab" | "classroom";
export type SlotStatus = "normal" | "affected" | "changed" | "no-solution";

export interface Room {
  id: string;
  name: string;
  type: RoomType;
}

export interface TimetableEntry {
  id: string;
  period: Period;
  className: Section;
  subject: string;
  faculty: string;
  room: string;
  status?: SlotStatus;
  changeNote?: string;
}

export interface FreePeriod {
  entity: string;
  kind: "faculty" | "room";
  range: string;
  periods: Period[];
}

export const PERIODS: { key: Period; label: string; meridiem: string }[] = [
  { key: "10-11", label: "10-11", meridiem: "AM" },
  { key: "11-12", label: "11-12", meridiem: "AM" },
  { key: "12-1", label: "12-1", meridiem: "PM" },
];

export const SECTIONS: Section[] = ["SY-A", "SY-B"];

export const ROOMS: Room[] = [
  { id: "301", name: "301", type: "classroom" },
  { id: "302", name: "302", type: "classroom" },
  { id: "303", name: "Room 303", type: "classroom" },
  { id: "Lab 1", name: "Lab 1", type: "lab" },
  { id: "Lab 2", name: "Lab 2", type: "lab" },
];

export const ROOM_TYPE_MAP: Record<string, RoomType> = Object.fromEntries(
  ROOMS.map((room) => [room.id, room.type])
);

export const TIMETABLE: TimetableEntry[] = [
  {
    id: "SY-A-10-11",
    period: "10-11",
    className: "SY-A",
    subject: "DSA",
    faculty: "Patil",
    room: "301",
    status: "normal",
  },
  {
    id: "SY-A-11-12",
    period: "11-12",
    className: "SY-A",
    subject: "DBMS Lab",
    faculty: "Kulkarni",
    room: "Lab 2",
    status: "normal",
  },
  {
    id: "SY-B-11-12",
    period: "11-12",
    className: "SY-B",
    subject: "DSA",
    faculty: "Patil",
    room: "302",
    status: "normal",
  },
  {
    id: "SY-B-12-1",
    period: "12-1",
    className: "SY-B",
    subject: "Maths",
    faculty: "Joshi",
    room: "302",
    status: "normal",
  },
];

export const FREE_PERIODS: FreePeriod[] = [
  {
    entity: "Joshi",
    kind: "faculty",
    range: "10-12",
    periods: ["10-11", "11-12"],
  },
  {
    entity: "Deshmukh",
    kind: "faculty",
    range: "11-1",
    periods: ["11-12", "12-1"],
  },
  {
    entity: "Kulkarni",
    kind: "faculty",
    range: "12-1",
    periods: ["12-1"],
  },
  {
    entity: "Room 303",
    kind: "room",
    range: "10-1",
    periods: ["10-11", "11-12", "12-1"],
  },
  {
    entity: "Lab 1",
    kind: "room",
    range: "12-1",
    periods: ["12-1"],
  },
];
