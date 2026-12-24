import { type FormEvent, useState } from "react";
import { type Api, isFake, type User } from "./api";
import { useAction } from "./hooks";

export function LoginPage({ api, onLogin }: { api: Api; onLogin: (user: User) => void }) {
  const [registering, setRegistering] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(isFake ? "alice@example.com" : "");
  const [password, setPassword] = useState(isFake ? "password123" : "");
  const { busy, error, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    run(async () => {
      if (registering) await api.register(name, email, password);
      onLogin(await api.login(email, password));
    });
  }

  return (
    <section className="narrow">
      <h1>{registering ? "Register" : "Log in"}</h1>
      <form onSubmit={submit}>
        {registering && (
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={100} required />
          </label>
        )}
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            maxLength={254}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={registering ? "new-password" : "current-password"}
            minLength={registering ? 8 : undefined}
            required
          />
          {registering && <small>At least 8 characters</small>}
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy}>{registering ? "Register" : "Log in"}</button>
      </form>
      <p className="quiet">
        {registering ? "Already registered?" : "No user yet?"}{" "}
        <button type="button" className="plain" onClick={() => setRegistering(!registering)}>
          {registering ? "Log in" : "Register"}
        </button>
      </p>
    </section>
  );
}
