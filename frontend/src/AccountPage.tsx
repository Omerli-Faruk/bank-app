import { type FormEvent, useEffect, useState } from "react";
import type { Api, Entry } from "./api";
import { useAction, useIdempotencyKey, useLoad } from "./hooks";
import { cleanAmount, formatMoney } from "./money";
import { formatDateTime } from "./time";

function describe(entry: Entry): string {
  if (entry.kind === "deposit") return "Deposit";
  return entry.amount.startsWith("-") ? `To account ${entry.other_account_id}` : `From account ${entry.other_account_id}`;
}

export function AccountPage({ api, accountId }: { api: Api; accountId: number }) {
  const accounts = useLoad(() => api.accounts(), [api, accountId]);
  const firstPage = useLoad(() => api.entries(accountId, null), [api, accountId]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const key = useIdempotencyKey();
  const deposit = useAction();
  const older = useAction();

  useEffect(() => {
    if (!firstPage.data) return;
    setEntries(firstPage.data.entries);
    setNextBefore(firstPage.data.next_before);
  }, [firstPage.data]);

  const account = accounts.data?.find((a) => a.id === accountId);

  function submit(event: FormEvent) {
    event.preventDefault();
    deposit.run(async () => {
      await api.deposit(accountId, cleanAmount(amount), key.current());
      key.renew();
      setAmount("");
      accounts.reload();
      firstPage.reload();
    });
  }

  if (firstPage.error ?? accounts.error) {
    return (
      <section>
        <a href="#/accounts">Back to accounts</a>
        <p className="error">{firstPage.error ?? accounts.error}</p>
      </section>
    );
  }
  if (!firstPage.data || !accounts.data) return <p className="quiet">Loading…</p>;

  return (
    <section>
      <a href="#/accounts">Back to accounts</a>
      <div className="heading">
        <div>
          <h1>Account {accountId}</h1>
          {account && <p className="balance">{formatMoney(account.balance)}</p>}
        </div>
        <form className="inline" onSubmit={submit}>
          <label>
            Amount
            <input
              inputMode="decimal"
              placeholder="0.00"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
                key.renew();
              }}
              required
            />
          </label>
          <button disabled={deposit.busy}>Deposit</button>
        </form>
      </div>
      {deposit.error && (
        <p className="error" role="alert">
          {deposit.error}
        </p>
      )}
      {entries.length === 0 ? (
        <p className="quiet">Nothing has moved in this account yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th className="number">Amount</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <td>{formatDateTime(entry.created_at)}</td>
                <td>{describe(entry)}</td>
                <td className="number">{formatMoney(entry.amount, true)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {older.error && <p className="error">{older.error}</p>}
      {nextBefore !== null && (
        <button
          type="button"
          className="secondary"
          disabled={older.busy}
          onClick={() =>
            older.run(async () => {
              const page = await api.entries(accountId, nextBefore);
              setEntries((shown) => [...shown, ...page.entries]);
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
