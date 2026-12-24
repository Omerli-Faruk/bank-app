import type { Api } from "./api";
import { useAction, useLoad } from "./hooks";
import { formatMoney, fromCents, toCents } from "./money";
import { formatDate } from "./time";

export function AccountsPage({ api }: { api: Api }) {
  const { data: accounts, error, reload } = useLoad(() => api.accounts(), [api]);
  const open = useAction();

  return (
    <section>
      <div className="heading">
        <h1>Accounts</h1>
        <button
          type="button"
          disabled={open.busy}
          onClick={() =>
            open.run(async () => {
              await api.openAccount();
              reload();
            })
          }
        >
          Open account
        </button>
      </div>
      {(error ?? open.error) && <p className="error">{error ?? open.error}</p>}
      {accounts?.length === 0 && <p className="quiet">No accounts yet. Open one to deposit money.</p>}
      {accounts && accounts.length > 0 && (
        <table className="accounts">
          <thead>
            <tr>
              <th>Account</th>
              <th>Opened</th>
              <th className="number">Balance</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.id}>
                <td>
                  <a href={`#/accounts/${account.id}`}>No. {account.id}</a>
                </td>
                <td>{formatDate(account.created_at)}</td>
                <td className="number">{formatMoney(account.balance)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2}>Total</td>
              <td className="number">
                {formatMoney(fromCents(accounts.reduce((sum, a) => sum + toCents(a.balance), 0n)))}
              </td>
            </tr>
          </tfoot>
        </table>
      )}
    </section>
  );
}
