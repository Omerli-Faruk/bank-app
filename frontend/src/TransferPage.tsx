import { type FormEvent, useState } from "react";
import { type Api, ApiError, type Transaction } from "./api";
import { useAction, useIdempotencyKey, useLoad } from "./hooks";
import { cleanAmount, formatMoney } from "./money";

export function TransferPage({ api }: { api: Api }) {
  const { data: accounts, error: loadError, reload } = useLoad(() => api.accounts(), [api]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [done, setDone] = useState<Transaction | null>(null);
  const key = useIdempotencyKey();
  const { busy, error, run } = useAction();

  /** A changed field makes it a different payment, so it gets a new key. */
  function change(set: (value: string) => void) {
    return (event: { target: { value: string } }) => {
      set(event.target.value);
      key.renew();
      setDone(null);
    };
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    run(async () => {
      const source = Number(from || accounts?.[0]?.id);
      try {
        setDone(await api.transfer(source, Number(to), cleanAmount(amount), key.current()));
      } catch (reason) {
        if (reason instanceof ApiError && reason.code === "not_found") {
          throw new Error(`There is no account number ${to}.`);
        }
        throw reason;
      }
      key.renew();
      setAmount("");
      reload();
    });
  }

  if (loadError) return <p className="error">{loadError}</p>;
  if (!accounts) return <p className="quiet">Loading…</p>;
  if (accounts.length === 0) {
    return (
      <section className="narrow">
        <h1>Transfer</h1>
        <p>
          You need an account to send money from. <a href="#/accounts">Open one</a>.
        </p>
      </section>
    );
  }

  return (
    <section className="narrow">
      <h1>Transfer</h1>
      <form onSubmit={submit}>
        <label>
          From
          <select value={from || accounts[0].id} onChange={change(setFrom)}>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                Account {account.id}, {formatMoney(account.balance)}
              </option>
            ))}
          </select>
        </label>
        <label>
          To account number
          <input inputMode="numeric" pattern="[0-9]+" value={to} onChange={change(setTo)} required />
        </label>
        <label>
          Amount
          <input inputMode="decimal" placeholder="0.00" value={amount} onChange={change(setAmount)} required />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy}>Send money</button>
      </form>
      {done && (
        <p className="done" role="status">
          Sent {formatMoney(done.amount)} from account {done.from_account_id} to account {done.to_account_id}. Transaction{" "}
          {done.id}.
        </p>
      )}
    </section>
  );
}
