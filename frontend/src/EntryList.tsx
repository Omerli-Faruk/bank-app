import type { Entry } from "./api";
import { formatMoney } from "./money";
import { formatDay, formatTime } from "./time";

function describe(entry: Entry): string {
  if (entry.kind === "deposit") return "Money added";
  if (entry.kind === "withdrawal") return "Money withdrawn";
  return entry.amount.startsWith("-")
    ? `Sent to account ${entry.other_account_id}`
    : `Received from account ${entry.other_account_id}`;
}

export function EntryList({ entries }: { entries: Entry[] }) {
  if (entries.length === 0) return <p>No transactions yet.</p>;
  return (
    <ul className="entries">
      {entries.map((entry) => (
        <li key={entry.id}>
          <div>
            <strong>{describe(entry)}</strong>
            <span>
              {formatDay(entry.created_at)}, {formatTime(entry.created_at)}
            </span>
          </div>
          <span className={entry.amount.startsWith("-") ? "sum" : "sum in"}>{formatMoney(entry.amount, true)}</span>
        </li>
      ))}
    </ul>
  );
}
