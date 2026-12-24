import { useCallback, useEffect, useState } from "react";
import type { Account, Api } from "./api";
import { HistoryPage } from "./HistoryPage";
import { HomePage } from "./HomePage";
import { errorMessage } from "./hooks";
import { MoneyPage } from "./MoneyPage";

export function Bank({ api, path }: { api: Api; path: string }) {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosenId, setChosenId] = useState<number | null>(null);

  const refresh = useCallback(async () => setAccounts(await api.accounts()), [api]);

  // Runs again when the page changes, so the balance on it is never an old one.
  useEffect(() => {
    let current = true;
    api.accounts().then(
      (loaded) => {
        if (!current) return;
        setAccounts(loaded);
        setError(null);
      },
      (reason) => current && setError(errorMessage(reason)),
    );
    return () => {
      current = false;
    };
  }, [api, path]);

  if (error) return <p className="error">{error}</p>;
  if (!accounts) return <p>Loading…</p>;

  const account = accounts.find((a) => a.id === chosenId) ?? accounts[0];

  if (account && path === "/add") return <MoneyPage key="add" mode="add" api={api} account={account} refresh={refresh} />;
  if (account && path === "/withdraw") {
    return <MoneyPage key="withdraw" mode="withdraw" api={api} account={account} refresh={refresh} />;
  }
  if (account && path === "/send") {
    return <MoneyPage key="send" mode="send" api={api} account={account} refresh={refresh} />;
  }
  if (account && path === "/history") return <HistoryPage key={account.id} api={api} account={account} />;
  return <HomePage api={api} accounts={accounts} account={account} onChoose={setChosenId} refresh={refresh} />;
}
