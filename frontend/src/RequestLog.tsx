import { useEffect, useState } from "react";
import { backendNames, onRequest, type RequestRecord } from "./api";

const shown = 6;

export function RequestLog() {
  const [records, setRecords] = useState<RequestRecord[]>([]);

  useEffect(() => onRequest((record) => setRecords((earlier) => [record, ...earlier].slice(0, shown))), []);

  return (
    <footer>
      <h2>Last requests</h2>
      <ol>
        {records.map((record) => (
          <li key={record.id}>
            <span>{backendNames[record.backend]}</span>
            <span>{record.method}</span>
            <span className="path">{record.path}</span>
            <span className={record.status === null || record.status >= 400 ? "failed" : undefined}>
              {record.status ?? "no answer"}
            </span>
            <span className="number">{record.ms} ms</span>
          </li>
        ))}
      </ol>
    </footer>
  );
}
