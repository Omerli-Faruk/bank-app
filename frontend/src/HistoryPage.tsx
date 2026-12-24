import { useEffect, useState } from "react";
import type { Account, Api, Entry } from "./api";
import { EntryList } from "./EntryList";
import { useAction, useLoad } from "./hooks";

export function HistoryPage({ api, account }: { api: Api; account: Account }) {
  const { data, error } = useLoad(() => api.entries(account.id, null), [api, account.id]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const older = useAction();

  useEffect(() => {
    if (!data) return;
    setEntries(data.entries);
    setNextBefore(data.next_before);
  }, [data]);

  return (
    <>
      <a className="back" href="#/">
        Back
      </a>
      <h1>History</h1>
      <p>Account number: {account.id}</p>
      {error && <p className="error">{error}</p>}
      {!data && !error && <p>Loading…</p>}
      {data && <EntryList entries={entries} />}
      {older.error && <p className="error">{older.error}</p>}
      {nextBefore !== null && (
        <button
          type="button"
          className="secondary"
          disabled={older.busy}
          onClick={() =>
            older.run(async () => {
              const page = await api.entries(account.id, nextBefore);
              setEntries((shown) => [...shown, ...page.entries]);
              setNextBefore(page.next_before);
            })
          }
        >
          Show older
        </button>
      )}
    </>
  );
}
