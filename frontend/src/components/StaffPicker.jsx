// A staff dropdown with filters above it, for forms that assign an engineer or a worker.
import { useState } from "react";
import { Select } from "./DashboardUI";
import {
  ANY_SPECIALIZATION,
  engineerOptionLabel,
  filterEngineers,
  filterWorkers,
  specializationsOf,
  workerOptionLabel,
} from "../utils/staffFilter";
import "./StaffPicker.css";

// Enter in a filter box must not submit the surrounding form.
const keepEnterHere = (event) => {
  if (event.key === "Enter") event.preventDefault();
};

/**
 * `kind` is "engineer" or "worker"; `people` use the shapes in utils/staffFilter.js. The chosen id
 * is submitted under `name`, like a plain Select. `pinned` options ({ value, label }) stay at the
 * top whatever the filters are: "Leave unassigned", or a project's current leader, so filtering never
 * silently swaps the saved choice. Workers are filtered by skills only: each form passes just the
 * workers it can use (e.g. available ones).
 *
 * The filters sit outside the field's <label> (and are skipped by review summaries), so a form's
 * summary and blank-field checks only see the real choice.
 */
export function StaffPicker({ kind, people, name, label, required = false, defaultValue, pinned = [] }) {
  const isEngineer = kind === "engineer";
  const [specialization, setSpecialization] = useState(ANY_SPECIALIZATION);
  const [minYears, setMinYears] = useState("");
  const [skills, setSkills] = useState("");
  const [chosen, setChosen] = useState(defaultValue == null ? undefined : String(defaultValue));

  const pinnedIds = new Set(pinned.map((o) => String(o.value)));
  const listed = people.filter((p) => !pinnedIds.has(String(p.id)));
  const matches = isEngineer ? filterEngineers(listed, { specialization, minYears }) : filterWorkers(listed, { skills });
  const options = [
    ...pinned.map((o) => ({ value: String(o.value), label: o.label })),
    ...matches.map((p) => ({ value: String(p.id), label: isEngineer ? engineerOptionLabel(p) : workerOptionLabel(p) })),
  ];
  // Keep the choice while it still matches; otherwise the Select falls back to the first option.
  const value = options.some((o) => String(o.value) === chosen) ? chosen : options[0] ? String(options[0].value) : "";
  const filtered = isEngineer ? specialization !== ANY_SPECIALIZATION || minYears !== "" : skills !== "";
  const noun = isEngineer ? "engineer" : "worker";

  function clearFilters() {
    setSpecialization(ANY_SPECIALIZATION);
    setMinYears("");
    setSkills("");
  }

  return (
    <div className="staff-picker">
      <label className="staff-picker-field">
        {label}
        <Select name={name} label={label} required={required} value={value} onChange={setChosen} options={options} />
      </label>
      {listed.length > 0 && (
        <div
          className="staff-picker-filters"
          data-summary-skip
          data-not-draft
          data-single={isEngineer ? undefined : ""}
          role="group"
          aria-label={`Filter ${noun}s`}
        >
          {isEngineer ? (
            <>
              <Select
                label="Filter by specialization"
                value={specialization}
                onChange={setSpecialization}
                options={[{ value: ANY_SPECIALIZATION, label: "Any specialization" }, ...specializationsOf(people)]}
              />
              <input
                type="number"
                min="0"
                step="1"
                inputMode="numeric"
                placeholder="Min. years"
                aria-label="Minimum years of experience"
                value={minYears}
                onChange={(event) => setMinYears(event.target.value)}
                onKeyDown={keepEnterHere}
              />
            </>
          ) : (
            <>
              <input
                type="search"
                placeholder="Skills, e.g. tiling"
                aria-label="Filter by skills"
                value={skills}
                onChange={(event) => setSkills(event.target.value)}
                onKeyDown={keepEnterHere}
              />
            </>
          )}
          <p className="staff-picker-count" aria-live="polite">
            {matches.length === 0 ? `No ${noun} matches.` : `${matches.length} of ${listed.length} ${noun}${listed.length === 1 ? "" : "s"}`}
            {filtered && (
              <button type="button" className="staff-picker-clear" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </p>
        </div>
      )}
    </div>
  );
}

/** Admin user rows (apiWorkspace / demo) to picker shapes. */
export const adminEngineer = (u) => ({ id: u.userId, name: u.name, specialization: u.specialty, years: u.years });
export const adminWorker = (u) => ({
  id: u.userId,
  name: u.name,
  skills: u.specialty,
  status: u.taskId ? "Assigned" : u.available === false ? "Unavailable" : "Available",
  taskRef: u.taskId ?? null,
});
