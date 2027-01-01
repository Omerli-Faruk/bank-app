import { useEffect, useState } from "react";
import { type Backend, backendNames, backends, isFake, onRequest, type RequestRecord } from "./api";

const shown = 8;
const kept = 50;

/** Not part of the bank: chooses the backend and lists its last requests. */
export function DeveloperBar({ backend, onChoose }: { backend: Backend; onChoose: (backend: Backend) => void }) {
  const [records, setRecords] = useState<RequestRecord[]>([]);

  useEffect(() => onRequest((record) => setRecords((earlier) => [record, ...earlier].slice(0, kept))), []);

  const visible = records.filter((record) => record.backend === backend).slice(0, shown);

  return (
    <footer>
      <div className="switch" role="group" aria-label="Backend">
        {(Object.keys(backendNames) as Backend[]).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={backend === option}
            disabled={!backends.includes(option)}
            onClick={() => onChoose(option)}
          >
            {backendNames[option]}
            {!backends.includes(option) && " (coming soon)"}
          </button>
        ))}
        {isFake && <span>Fake data, no backend</span>}
      </div>
      <details>
        <summary>Requests</summary>
        <ol>
          {visible.map((record) => (
            <li key={record.id}>
              <span>{backendNames[record.backend]}</span>
              <span>{record.method}</span>
              <span className="path">{record.path}</span>
              <span className={record.status === null || record.status >= 400 ? "failed" : undefined}>
                {record.status ?? "no answer"}
              </span>
              <span>{record.ms} ms</span>
            </li>
          ))}
        </ol>
      </details>
    </footer>
  );
}
