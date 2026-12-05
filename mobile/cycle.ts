export type MetricKey = "mood" | "energy" | "productivity" | "social";
export type CustomTracker = { id: string; name: string };
export type Entry = { entryDate: string; cycleStart: string; cycleDay: number; notes: string; customRatings?: Record<string, number> } & Partial<Record<MetricKey, number>>;
export type PhaseSettings = { cycleStart: string; winterEnd: number; springEnd: number; summerEnd: number };
export type TrackerData = { cycles: { startDate: string }[]; entries: Entry[]; phases: PhaseSettings[]; customTrackers?: CustomTracker[] };

export const iso = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
export const dayDiff = (later: string, earlier: string) =>
  Math.round((Date.parse(later) - Date.parse(earlier)) / 86_400_000);
export const shiftDate = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

export function createSample(today: string): TrackerData {
  const currentStart = shiftDate(today, -11);
  const starts = [shiftDate(currentStart, -56), shiftDate(currentStart, -28), currentStart];
  const energy = [2, 2, 3, 2, 3, 4, 3, 4, 5, 3, 4, 4, 5, 4, 4, 3, 4, 3, 3, 4, 3, 4, 3, 2, 3, 2, 2, 2];
  const entries = starts.flatMap((cycleStart, index) =>
    energy.slice(0, index === 2 ? 11 : 28).map((value, day) => ({
      entryDate: shiftDate(cycleStart, day),
      cycleStart,
      cycleDay: day + 1,
      energy: index === 2 ? value : Math.min(5, value + (day % 4 === index ? 1 : 0)),
      mood: Math.min(5, value + (day % 3 === 0 ? 1 : 0)),
      productivity: Math.max(1, value - (day % 4 === 0 ? 1 : 0)),
      social: Math.max(1, value - (day % 3 === 0 ? 1 : 0)),
      notes: "",
    })),
  );
  return { cycles: starts.map((startDate) => ({ startDate })), entries, phases: [] };
}
