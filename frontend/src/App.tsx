import { useEffect, useMemo, useState } from "react";
import { AdminPage } from "./AdminPage";
import { ApiError, type Backend, backends, createApi, onLoggedOut, type User } from "./api";
import { Bank } from "./Bank";
import { DeveloperBar } from "./DeveloperBar";
import { errorMessage, useAction, useHash } from "./hooks";
import { LoginPage } from "./LoginPage";

type Session = { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; user: User | null };

const backendKey = "backend";

export function App() {
  const [backend, setBackend] = useState<Backend>(
    () => backends.find((name) => name === localStorage.getItem(backendKey)) ?? backends[0],
  );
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
    localStorage.setItem(backendKey, next);
    setBackend(next);
  }

  const user = session.state === "ready" ? session.user : null;

  function content() {
    if (session.state === "loading") return <p>Loading…</p>;
    if (session.state === "failed") {
      return (
        <>
          <p className="error">{session.message}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </>
      );
    }
    if (!session.user) return <LoginPage api={api} onLogin={(next) => setSession({ state: "ready", user: next })} />;
    if (path === "/admin" && session.user.is_admin) return <AdminPage api={api} />;
    return <Bank key={session.user.id} api={api} path={path} />;
  }

  return (
    <>
      <p className="notice">Demo app. No real money. Do not use a real password.</p>
      <header>
        <strong className="brand">Ledger Bank</strong>
        {user && (
          <>
            <span className="who">{user.name}</span>
            {user.is_admin && path !== "/admin" && <a href="#/admin">All accounts</a>}
            <button
              type="button"
              className="link"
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
          </>
        )}
      </header>
      <main>
        {logout.error && <p className="error">{logout.error}</p>}
        {content()}
      </main>
      <DeveloperBar backend={backend} onChoose={choose} />
    </>
  );
}
