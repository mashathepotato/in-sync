import { useState } from "react";
import type { Entry } from "./demo";

export function EnergyPattern({ entries, cycleStart }: { entries: Entry[]; cycleStart?: string }) {
  const [showEvidence, setShowEvidence] = useState(false);
  const logged = entries
    .filter((entry): entry is Entry & { energy: number } => entry.cycleStart === cycleStart && entry.energy !== undefined)
    .sort((a, b) => a.cycleDay - b.cycleDay);
  const early = logged.filter((entry) => entry.cycleDay <= 5);
  const later = logged.filter((entry) => entry.cycleDay > 5);
  const average = (group: typeof logged) => (group.reduce((sum, entry) => sum + entry.energy, 0) / group.length).toFixed(1);
  const lastDay = logged.at(-1)?.cycleDay ?? 0;

  return (
    <section className="pattern-card" aria-labelledby="energy-title">
      <span className="card-label">Current cycle</span>
      <h2 id="energy-title">Energy over time</h2>
      {logged.length ? (
        <>
          <p className="supporting">Daily energy ratings on a 1–5 scale.</p>
          <div className="chart-scroll">
            <div className="comparison-chart" style={{ gridTemplateColumns: `repeat(${lastDay}, minmax(24px, 1fr))` }} aria-label="Energy ratings by cycle day">
              {Array.from({ length: lastDay }, (_, index) => {
                const day = index + 1;
                const entry = logged.find((item) => item.cycleDay === day);
                return <div className="chart-column" key={day} role="img" aria-label={entry ? `Cycle day ${day}, energy ${entry.energy} out of 5` : `Cycle day ${day}, no energy rating`}>
                  <div className="bars" aria-hidden="true">{entry && <i style={{ height: `${entry.energy / 5 * 100}%` }} />}</div>
                  <span aria-hidden="true">{day}</span>
                </div>;
              })}
            </div>
          </div>
          <p className="chart-caption">Cycle day</p>
          {early.length > 0 && later.length > 0 && (
            <div className="energy-observation">
              <h3>What stands out</h3>
              <p>Energy averaged <strong>{average(early)}/5</strong> on cycle days 1–5 and <strong>{average(later)}/5</strong> on days 6–{lastDay}.</p>
              <p className="supporting">These check-ins show how ratings varied over time.</p>
              <button className="text-button" aria-expanded={showEvidence} aria-controls="energy-evidence" onClick={() => setShowEvidence(!showEvidence)}>{showEvidence ? "Hide entries" : "Show me why"}</button>
              {showEvidence && <ul id="energy-evidence" className="evidence-list">{logged.map((entry) => <li key={entry.entryDate}><strong>Day {entry.cycleDay}</strong><span>{entry.energy}/5 energy</span></li>)}</ul>}
            </div>
          )}
        </>
      ) : <p className="supporting">Save an energy check-in to see it on the chart.</p>}
    </section>
  );
}
