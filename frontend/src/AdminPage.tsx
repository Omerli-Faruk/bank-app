import { useEffect, useState } from "react";
import type { AdminAccount, Api } from "./api";
import { useAction, useLoad } from "./hooks";
import { formatMoney } from "./money";

export function AdminPage({ api }: { api: Api }) {
  const { data, error, reload } = useLoad(() => api.adminAccounts(null), [api]);
  const [accounts, setAccounts] = useState<AdminAccount[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const older = useAction();

  useEffect(() => {
    if (!data) return;
    setAccounts(data.accounts);
    setNextBefore(data.next_before);
  }, [data]);

  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="quiet">Loading…</p>;

  return (
    <section>
      <div className="heading">
        <h1>All accounts</h1>
        <button type="button" className="secondary" onClick={reload}>
          Check again
        </button>
      </div>
      <p className={data.ledger_ok ? "done" : "error"}>
        {data.ledger_ok
          ? "The ledger adds up: every balance equals the sum of its entries."
          : "The ledger does not add up: at least one balance differs from the sum of its entries."}
      </p>
      <table>
        <thead>
          <tr>
            <th>Account</th>
            <th>Owner</th>
            <th className="number">Balance</th>
            <th className="number">Sum of entries</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((account) => (
            <tr key={account.id} className={account.balance === account.entries_total ? undefined : "mismatch"}>
              <td>No. {account.id}</td>
              <td>{account.owner ?? "Bank cash"}</td>
              <td className="number">{formatMoney(account.balance)}</td>
              <td className="number">{formatMoney(account.entries_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {older.error && <p className="error">{older.error}</p>}
      {nextBefore !== null && (
        <button
          type="button"
          className="secondary"
          disabled={older.busy}
          onClick={() =>
            older.run(async () => {
              const page = await api.adminAccounts(nextBefore);
              setAccounts((shown) => [...shown, ...page.accounts]);
              setNextBefore(page.next_before);
            })
          }
        >
          Show older
        </button>
      )}
    </section>
  );
}
