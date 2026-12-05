import { useEffect, useMemo, useState } from "react";
import { createSample, dayDiff, iso, shiftDate, type Entry, type MetricKey, type PhaseSettings, type TrackerData } from "./demo";
import { EnergyPattern } from "./EnergyPattern";

const metrics = [
  { key: "mood", label: "Mood", low: "rough", high: "great", icon: "☀" },
  { key: "energy", label: "Energy", low: "empty", high: "charged", icon: "↗" },
  { key: "productivity", label: "Productivity", low: "stuck", high: "flowing", icon: "✓" },
  { key: "social", label: "Social", low: "need space", high: "connected", icon: "♡" },
] as const;

type Tab = "today" | "patterns" | "history";
type HistoryRange = "1" | "3" | "6" | "all";
type Season = "winter" | "spring" | "summer" | "fall";

const prettyDate = (date: string, long = false) =>
  new Intl.DateTimeFormat("en-GB", long ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00`));
const defaultPhaseSettings = (cycleStart: string, cycleLength: number): PhaseSettings => {
  const ovulationDay = Math.max(12, cycleLength - 14);
  return { cycleStart, winterEnd: 5, springEnd: Math.max(6, ovulationDay - 3), summerEnd: ovulationDay + 2 };
};
const seasonForDay = (day: number, settings: PhaseSettings): Season => {
  if (day <= settings.winterEnd) return "winter";
  if (day <= settings.springEnd) return "spring";
  if (day <= settings.summerEnd) return "summer";
  return "fall";
};
const seasonLabels: Record<Season, string> = {
  winter: "Winter · bleeding",
  spring: "Spring · follicular",
  summer: "Summer · ovulation",
  fall: "Fall · luteal",
};
const storageKey = "in-sync-check-in-preview-v1";

function loadSample(today: string): TrackerData {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return JSON.parse(saved) as TrackerData;
  } catch {
    // The preview also works when browser storage is unavailable.
  }
  return createSample(today);
}

export default function Home() {
  const today = iso(new Date());
  const [data, setData] = useState(() => loadSample(today));
  const [tab, setTab] = useState<Tab>("today");
  const [selectedDate, setSelectedDate] = useState(today);
  const [ratings, setRatings] = useState<Partial<Record<MetricKey, number>>>({});
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState("");
  const [showStart, setShowStart] = useState(false);
  const [newCycleDate, setNewCycleDate] = useState(today);
  const [historyCycle, setHistoryCycle] = useState(() => data.cycles.at(-1)?.startDate ?? today);
  const [historyRange, setHistoryRange] = useState<HistoryRange>("1");
  const [editingPhases, setEditingPhases] = useState<(PhaseSettings & { cycleLength: number }) | null>(null);
  const [phaseStatus, setPhaseStatus] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(data));
    } catch {
      // Keep edits in memory when browser storage is unavailable.
    }
  }, [data]);

  const sortedCycles = useMemo(() => [...data.cycles].sort((a, b) => a.startDate.localeCompare(b.startDate)), [data.cycles]);
  const activeCycle = [...sortedCycles].reverse().find((cycle) => cycle.startDate <= selectedDate) ?? sortedCycles[0];
  const cycleDay = activeCycle ? Math.max(1, dayDiff(selectedDate, activeCycle.startDate) + 1) : 1;
  const existing = data.entries.find((entry) => entry.entryDate === selectedDate);

  useEffect(() => {
    // Changing the selected calendar day intentionally replaces the editor draft.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRatings(existing ? Object.fromEntries(metrics.map((m) => [m.key, existing[m.key]]).filter(([, value]) => value)) : {});
    setNotes(existing?.notes ?? "");
  }, [selectedDate, existing]);

  const completed = metrics.filter((m) => ratings[m.key]).length;
  const previousCycles = sortedCycles.slice(0, -1);
  const cycleLengths = previousCycles.map((cycle, index) => dayDiff(sortedCycles[index + 1].startDate, cycle.startDate));
  const averageLength = cycleLengths.length ? Math.round(cycleLengths.reduce((a, b) => a + b, 0) / cycleLengths.length) : 0;
  const predictedDate = activeCycle && averageLength ? shiftDate(activeCycle.startDate, averageLength) : "";
  const currentStreak = useMemo(() => {
    const dates = new Set(data.entries.filter((entry) => metrics.every((m) => entry[m.key])).map((entry) => entry.entryDate));
    let streak = 0;
    const cursor = new Date(`${today}T12:00:00`);
    while (dates.has(iso(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }
    return streak;
  }, [data.entries, today]);
  function save() {
    if (!activeCycle) return;
    const entry: Entry = { entryDate: selectedDate, cycleStart: activeCycle.startDate, cycleDay, ...ratings, notes };
    setData((current) => ({
      ...current,
      entries: [...current.entries.filter((item) => item.entryDate !== selectedDate), entry],
    }));
    setStatus("Saved");
    window.setTimeout(() => setStatus(""), 1800);
  }

  function startCycle() {
    if (!newCycleDate || newCycleDate > today) return;
    setData((current) => {
      const cycles = [...new Set([...current.cycles.map((cycle) => cycle.startDate), newCycleDate])].sort();
      return {
        ...current,
        cycles: cycles.map((startDate) => ({ startDate })),
        entries: current.entries.map((entry) => {
          const cycleStart = cycles.findLast((date) => date <= entry.entryDate) ?? entry.cycleStart;
          return { ...entry, cycleStart, cycleDay: dayDiff(entry.entryDate, cycleStart) + 1 };
        }),
      };
    });
    setShowStart(false);
    setHistoryCycle(newCycleDate);
    setSelectedDate(newCycleDate);
    setTab("today");
  }

  function openPhaseEditor(cycleStart: string, cycleLength: number) {
    const settings = data.phases.find((phase) => phase.cycleStart === cycleStart) ?? defaultPhaseSettings(cycleStart, cycleLength);
    setEditingPhases({ ...settings, cycleLength });
    setPhaseStatus("");
  }

  function savePhases() {
    if (!editingPhases) return;
    const { cycleStart, winterEnd, springEnd, summerEnd, cycleLength } = editingPhases;
    if (winterEnd < 1 || springEnd <= winterEnd || summerEnd <= springEnd || summerEnd >= cycleLength) {
      setPhaseStatus(`Use increasing days, with Fall beginning by day ${cycleLength}.`);
      return;
    }
    setData((current) => ({
      ...current,
      phases: [...current.phases.filter((phase) => phase.cycleStart !== cycleStart), { cycleStart, winterEnd, springEnd, summerEnd }],
    }));
    setEditingPhases(null);
  }

  const historyStartIndex = Math.max(0, sortedCycles.findIndex((cycle) => cycle.startDate === historyCycle));
  const historyRangeCount = historyRange === "all" ? sortedCycles.length : Number(historyRange);
  const displayedCycles = [...sortedCycles.slice(0, historyStartIndex + 1)].reverse().slice(0, historyRangeCount);

  return (
    <main>
      <header className="topbar">
        <button className="brand" onClick={() => setTab("today")}><span className="brand-mark" aria-hidden="true">I</span><span>In Sync</span></button>
        <nav aria-label="Main navigation">
          {(["today", "patterns", "history"] as const).map((name) => (
            <button key={name} className={tab === name ? "active" : ""} aria-current={tab === name ? "page" : undefined} onClick={() => { setTab(name); window.scrollTo({ top: 0 }); }}>{name[0].toUpperCase() + name.slice(1)}</button>
          ))}
        </nav>
        <button className="period-button" aria-label="Period started" onClick={() => setShowStart(true)}><span>+</span> Period started</button>
      </header>
      <div className="sample-banner"><strong>Sample data</strong><span>Fictional cycle and check-ins</span></div>

      {tab === "today" && (
        <div className="page-shell today-layout">
          <section className="entry-panel">
            <div className="eyebrow">{prettyDate(selectedDate, true)}</div>
            <div className="title-row">
              <div>
                <h1>How are you today?</h1>
                <p>Cycle day {cycleDay}. Tap the number that feels closest.</p>
              </div>
              <div className="date-navigator">
                <span>{selectedDate === today ? "Today" : "Backfilling a missed day"}</span>
                <div>
                  <button aria-label="Previous day" disabled={selectedDate <= sortedCycles[0].startDate} onClick={() => setSelectedDate(shiftDate(selectedDate, -1))}>‹</button>
                  <input aria-label="Entry date" type="date" value={selectedDate} max={today} onChange={(e) => { if (e.target.value && e.target.value <= today && e.target.value >= sortedCycles[0].startDate) setSelectedDate(e.target.value); }} min={sortedCycles[0].startDate} />
                  <button aria-label="Next day" disabled={selectedDate >= today} onClick={() => setSelectedDate(shiftDate(selectedDate, 1))}>›</button>
                </div>
              </div>
            </div>
            {selectedDate !== today && <div className="backfill-banner"><span>↶</span><div><strong>Logging {prettyDate(selectedDate)}</strong><small>Existing ratings load automatically. Change anything you remember, then save.</small></div><button onClick={() => setSelectedDate(today)}>Return to today</button></div>}
            <div className="metrics">
              {metrics.map((metric) => (
                <div className="metric" key={metric.key}>
                  <div className="metric-name"><span>{metric.icon}</span><strong>{metric.label}</strong></div>
                  <div className="scale">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button key={value} className={ratings[metric.key] === value ? "selected" : ""} aria-label={`${metric.label} ${value} out of 5`} aria-pressed={ratings[metric.key] === value} onClick={() => setRatings((old) => ({ ...old, [metric.key]: value }))}>{value}</button>
                    ))}
                  </div>
                  <div className="scale-labels"><span>{metric.low}</span><span>{metric.high}</span></div>
                </div>
              ))}
            </div>
            <label className="notes"><span>A note for future you <small>optional</small></span><textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth remembering about today?" /></label>
            <div className="save-row">
              <span>{completed}/{metrics.length} signals rated</span>
              <button className="save" onClick={save} disabled={!completed}>{status || (existing ? "Update this day" : selectedDate === today ? "Save today" : "Save missed day")}</button>
            </div>
          </section>
          <aside>
            <div className="cycle-card">
              <span className="card-label">Current cycle</span>
              <strong className="day-number">{cycleDay}</strong>
              <span>day</span>
              <div className="progress"><i style={{ width: `${Math.min(100, cycleDay / (averageLength || 35) * 100)}%` }} /></div>
              <div className="cycle-meta"><span>Started <b>{activeCycle ? prettyDate(activeCycle.startDate) : "—"}</b></span><span>Typical <b>{averageLength || "—"} days</b></span></div>
              {predictedDate && <p className="prediction">Sample cycle estimate for the next period <strong>{prettyDate(predictedDate)}</strong>.</p>}
            </div>
            <div className="streak-card"><span>✦</span><div><strong>{currentStreak} day streak</strong><p>Consistency makes your patterns clearer.</p></div></div>
          </aside>
        </div>
      )}

      {tab === "patterns" && (
        <div className="page-shell patterns-page">
          <h1>Patterns</h1>
          <EnergyPattern entries={data.entries} cycleStart={sortedCycles.at(-1)?.startDate} />
          <section className="pattern-card">
            <div><span className="card-label">Average signal by cycle day</span><h2>Your monthly rhythm</h2></div>
            <div className="heat-table">
              <div className="heat-row header"><b>Signal</b>{Array.from({ length: 35 }, (_, i) => <span key={i}>{i % 5 === 0 ? i + 1 : ""}</span>)}</div>
              {metrics.map((metric) => <div className="heat-row" key={metric.key}><b>{metric.label}</b>{Array.from({ length: 35 }, (_, i) => {
                const values = data.entries.filter((e) => e.cycleDay === i + 1 && e[metric.key]).map((e) => e[metric.key] as number);
                const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
                return <span key={i} title={average ? `${metric.label}, day ${i + 1}: ${average.toFixed(1)}` : "No data"} style={{ opacity: average ? .2 + average * .16 : .06 }} />;
              })}</div>)}
            </div>
          </section>
        </div>
      )}

      {tab === "history" && (
        <div className="page-shell history-page">
          <div className="history-heading"><div><h1>Cycle history</h1><p>Your recent check-ins by cycle day.</p></div>
            <div className="history-controls">
              <label><span>Start from</span><select value={historyCycle} onChange={(e) => setHistoryCycle(e.target.value)}>{[...sortedCycles].reverse().map((cycle) => <option key={cycle.startDate} value={cycle.startDate}>{prettyDate(cycle.startDate)}</option>)}</select></label>
              <label><span>Show</span><select value={historyRange} onChange={(e) => setHistoryRange(e.target.value as HistoryRange)}>
                <option value="1">Latest cycle</option><option value="3">3 cycles</option><option value="6">6 cycles</option><option value="all">All cycles</option>
              </select></label>
            </div>
          </div>
          <div className="season-legend" aria-label="Cycle phase legend">
            {(Object.keys(seasonLabels) as Season[]).map((season) => <span key={season}><i className={`season-dot ${season}`} />{seasonLabels[season]}</span>)}
          </div>
          <div className="cycle-sheets">
            {displayedCycles.map((cycle) => {
              const cycleIndex = sortedCycles.findIndex((item) => item.startDate === cycle.startDate);
              const nextCycle = sortedCycles[cycleIndex + 1];
              const logged = data.entries.filter((entry) => entry.cycleStart === cycle.startDate);
              const cycleLength = nextCycle ? dayDiff(nextCycle.startDate, cycle.startDate) : Math.max(averageLength || 28, ...logged.map((entry) => entry.cycleDay));
              const phaseSettings = data.phases.find((phase) => phase.cycleStart === cycle.startDate) ?? defaultPhaseSettings(cycle.startDate, cycleLength);
              const days = Array.from({ length: cycleLength }, (_, index) => index + 1);
              const segments = days.reduce<{ season: Season; from: number; to: number }[]>((result, day) => {
                const season = seasonForDay(day, phaseSettings);
                const last = result.at(-1);
                if (last?.season === season) last.to = day;
                else result.push({ season, from: day, to: day });
                return result;
              }, []);
              return <section className="sheet-wrap cycle-sheet" key={cycle.startDate}>
                <div className="cycle-sheet-title"><div><span>{nextCycle ? "Completed cycle" : "Current cycle"}</span><strong>{prettyDate(cycle.startDate)}</strong></div><div className="sheet-actions"><span>{nextCycle ? `${cycleLength} days` : `day ${dayDiff(today, cycle.startDate) + 1}`}</span><button onClick={() => openPhaseEditor(cycle.startDate, cycleLength)}>Adjust phases</button></div></div>
                <table>
                  <thead>
                    <tr className="season-row"><th>Phase</th>{segments.map((segment) => <th className={`season-${segment.season}`} colSpan={segment.to - segment.from + 1} key={segment.season}>{seasonLabels[segment.season]}</th>)}</tr>
                    <tr><th>Cycle day</th>{days.map((day) => {
                      const dayDate = shiftDate(cycle.startDate, day - 1);
                      return <th className={`day-head season-${seasonForDay(day, phaseSettings)}`} key={day}><button disabled={dayDate > today} title={dayDate <= today ? `Log ${prettyDate(dayDate)}` : "Future day"} onClick={() => { setSelectedDate(dayDate); setTab("today"); window.scrollTo({ top: 0, behavior: "smooth" }); }}><span>{day}</span><small>{new Date(`${dayDate}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short" })}</small></button></th>;
                    })}</tr>
                  </thead>
                  <tbody>{metrics.map((metric) => <tr key={metric.key}><th>{metric.label}</th>{days.map((day) => {
                    const entry = logged.find((item) => item.cycleDay === day);
                    return <td key={day} className={entry?.[metric.key] ? `value-${entry[metric.key]}` : ""}>{entry?.[metric.key] ?? ""}</td>;
                  })}</tr>)}</tbody>
                </table>
              </section>;
            })}
          </div>
          <div className="cycle-list">{[...sortedCycles].reverse().map((cycle, index) => {
            const next = sortedCycles[sortedCycles.findIndex((c) => c.startDate === cycle.startDate) + 1];
            return <button className={historyCycle === cycle.startDate ? "selected-cycle" : ""} key={cycle.startDate} onClick={() => { setHistoryCycle(cycle.startDate); window.scrollTo({ top: 0, behavior: "smooth" }); }}><span>{index === 0 ? "Current" : "Recorded"}</span><strong>{prettyDate(cycle.startDate)}</strong><small>{next ? `${dayDiff(next.startDate, cycle.startDate)} day cycle` : `${data.entries.filter((entry) => entry.cycleStart === cycle.startDate).length} days logged`}</small></button>;
          })}</div>
        </div>
      )}

      {showStart && <div className="modal-backdrop" onClick={() => setShowStart(false)}><div className="modal" onClick={(e) => e.stopPropagation()}><button className="close" onClick={() => setShowStart(false)}>×</button><span className="modal-icon">◒</span><h2>Start a new cycle</h2><p>Choose the first day of bleeding. This becomes cycle day 1.</p><label>Period start date<input type="date" max={today} value={newCycleDate} onChange={(e) => setNewCycleDate(e.target.value)} /></label><button className="save full" onClick={startCycle}>Start new cycle</button></div></div>}
      {editingPhases && <div className="modal-backdrop" onClick={() => setEditingPhases(null)}><div className="modal phase-modal" onClick={(e) => e.stopPropagation()}><button className="close" onClick={() => setEditingPhases(null)}>×</button><span className="modal-icon">◐</span><h2>Adjust this cycle’s phases</h2><p>Set the last day of each colored phase for the cycle beginning {prettyDate(editingPhases.cycleStart)}. Fall fills the remaining days.</p><div className="phase-fields">
        {([
          ["winterEnd", "winter", "Winter · bleeding"],
          ["springEnd", "spring", "Spring · follicular"],
          ["summerEnd", "summer", "Summer · ovulation"],
        ] as const).map(([key, season, label]) => <label key={key}><span><i className={`season-dot ${season}`} />{label}</span><span>through day <input type="number" min="1" max={editingPhases.cycleLength - 1} value={editingPhases[key]} onChange={(e) => setEditingPhases((current) => current ? { ...current, [key]: Number(e.target.value) } : current)} /></span></label>)}
        <div className="fall-preview"><span><i className="season-dot fall" />Fall · luteal</span><strong>day {editingPhases.summerEnd + 1} onward</strong></div>
      </div>{phaseStatus && <p className="form-error">{phaseStatus}</p>}<button className="save full" onClick={savePhases}>Save phase colors</button></div></div>}
    </main>
  );
}
