import { useEffect, useMemo, useState } from "react";
import { AccountPage } from "./AccountPage";
import { AccountsPage } from "./AccountsPage";
import { AdminPage } from "./AdminPage";
import { ApiError, type Backend, backendNames, createApi, isFake, onLoggedOut, type User } from "./api";
import { errorMessage, useAction, useHash } from "./hooks";
import { LoginPage } from "./LoginPage";
import { RequestLog } from "./RequestLog";
import { TransferPage } from "./TransferPage";

type Session = { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; user: User | null };

const backendKey = "backend";

export function App() {
  const [backend, setBackend] = useState<Backend>(() => (localStorage.getItem(backendKey) === "py" ? "py" : "go"));
  const api = useMemo(() => createApi(backend), [backend]);
  const [session, setSession] = useState<Session>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = useHash();
  const logout = useAction();

  useEffect(() => onLoggedOut(() => setSession({ state: "ready", user: null })), []);

  // The session is in the shared database, so a switch keeps the user logged in.
  useEffect(() => {
    let current = true;
    api.me().then(
      (user) => current && setSession({ state: "ready", user }),
      (error) => {
        if (!current) return;
        if (error instanceof ApiError && error.code === "not_logged_in") return;
        setSession({ state: "failed", message: errorMessage(error) });
      },
    );
    return () => {
      current = false;
    };
  }, [api, attempt]);

  function choose(next: Backend) {
    if (next === backend) return;
    localStorage.setItem(backendKey, next);
    setBackend(next);
  }

  const user = session.state === "ready" ? session.user : null;

  function link(target: string, label: string) {
    const active = path === target || (target === "/accounts" && path.startsWith("/accounts/"));
    return (
      <a href={`#${target}`} aria-current={active ? "page" : undefined}>
        {label}
      </a>
    );
  }

  function content() {
    if (session.state === "loading") return <p className="quiet">Loading…</p>;
    if (session.state === "failed") {
      return (
        <div className="notice">
          <p>{session.message}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      );
    }
    if (!session.user) return <LoginPage api={api} onLogin={(next) => setSession({ state: "ready", user: next })} />;

    const account = /^\/accounts\/(\d+)$/.exec(path);
    if (account) return <AccountPage key={account[1]} api={api} accountId={Number(account[1])} />;
    if (path === "/transfer") return <TransferPage api={api} />;
    if (path === "/admin" && session.user.is_admin) return <AdminPage api={api} />;
    return <AccountsPage api={api} />;
  }

  return (
    <>
      <header>
        <div className="bar">
          <strong className="brand">Ledger Bank</strong>
          {user && (
            <nav>
              {link("/accounts", "Accounts")}
              {link("/transfer", "Transfer")}
              {user.is_admin && link("/admin", "All accounts")}
            </nav>
          )}
          <div className="switch" role="group" aria-label="Backend">
            {(["go", "py"] as const).map((option) => (
              <button key={option} type="button" aria-pressed={backend === option} onClick={() => choose(option)}>
                {backendNames[option]}
              </button>
            ))}
          </div>
          {user && (
            <div className="who">
              <span>{user.name}</span>
              <button
                type="button"
                className="plain"
                disabled={logout.busy}
                onClick={() =>
                  logout.run(async () => {
                    await api.logout();
                    setSession({ state: "ready", user: null });
                    location.hash = "";
                  })
                }
              >
                Log out
              </button>
            </div>
          )}
        </div>
      </header>
      <main>
        {isFake && <p className="fake">Fake data. No backend is running, and both buttons show the same data.</p>}
        {logout.error && <p className="error">{logout.error}</p>}
        {content()}
      </main>
      <RequestLog />
    </>
  );
}
