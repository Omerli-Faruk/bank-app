import type { Account, Api } from "./api";
import { EntryList } from "./EntryList";
import { useAction, useLoad } from "./hooks";
import { formatMoney } from "./money";

type Props = {
  api: Api;
  accounts: Account[];
  account: Account | undefined;
  onChoose: (id: number) => void;
  refresh: () => Promise<void>;
};

const icons = {
  add: "M12 5v14M5 12h14",
  withdraw: "M5 12h14",
  send: "M5 12h14M13 6l6 6-6 6",
};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={icons[name]} />
    </svg>
  );
}

export function HomePage({ api, accounts, account, onChoose, refresh }: Props) {
  const open = useAction();

  function openAccount() {
    open.run(async () => {
      const created = await api.openAccount();
      await refresh();
      onChoose(created.id);
    });
  }

  if (!account) {
    return (
      <>
        <h1 className="center">Welcome</h1>
        <p className="center">Open an account to start.</p>
        {open.error && <p className="error">{open.error}</p>}
        <button type="button" disabled={open.busy} onClick={openAccount}>
          Open my account
        </button>
      </>
    );
  }

  return (
    <>
      {accounts.length > 1 && (
        <div className="choices" role="group" aria-label="Choose an account">
          {accounts.map((a) => (
            <button key={a.id} type="button" aria-pressed={a.id === account.id} onClick={() => onChoose(a.id)}>
              Account {a.id}
            </button>
          ))}
        </div>
      )}

      <div className="balance">
        <h1>Your money</h1>
        <p className="amount">{formatMoney(account.balance)}</p>
        <p>
          Account number: <strong>{account.id}</strong>
        </p>
      </div>

      <nav className="actions">
        <a href="#/add">
          <Icon name="add" />
          Add money
        </a>
        <a href="#/withdraw">
          <Icon name="withdraw" />
          Withdraw money
        </a>
        <a href="#/send">
          <Icon name="send" />
          Send money
        </a>
      </nav>

      <Recent key={account.id} api={api} account={account} />

      {open.error && <p className="error">{open.error}</p>}
      <button type="button" className="link" disabled={open.busy} onClick={openAccount}>
        Open another account
      </button>
    </>
  );
}

function Recent({ api, account }: { api: Api; account: Account }) {
  const { data, error } = useLoad(() => api.entries(account.id, null, 3), [api, account.id, account.balance]);
  return (
    <section>
      <h2>Last transactions</h2>
      {error && <p className="error">{error}</p>}
      {data && <EntryList entries={data.entries} />}
      {data && data.entries.length > 0 && (
        <a className="button secondary" href="#/history">
          See all history
        </a>
      )}
    </section>
  );
}
