import { type FormEvent, useState } from "react";
import { type Api, isFake, type User } from "./api";
import { useAction } from "./hooks";

export function LoginPage({ api, onLogin }: { api: Api; onLogin: (user: User) => void }) {
  const [registering, setRegistering] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState(isFake ? "alice@example.com" : "");
  const [password, setPassword] = useState(isFake ? "password123" : "");
  const [visible, setVisible] = useState(false);
  const { busy, error, run } = useAction();

  function submit(event: FormEvent) {
    event.preventDefault();
    run(async () => {
      if (registering) await api.register(name, email, password);
      onLogin(await api.login(email, password));
    });
  }

  function change() {
    setRegistering(!registering);
    setEmail("");
    setPassword("");
  }

  return (
    <>
      <h1 className="center">{registering ? "New customer" : "Log in"}</h1>
      <form onSubmit={submit}>
        {registering && (
          <label>
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={50} required />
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
          {registering ? "Password (at least 8 characters, no spaces)" : "Password"}
          <input
            type={visible ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={registering ? "new-password" : "current-password"}
            minLength={registering ? 8 : undefined}
            required
          />
        </label>
        <label className="check">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />
          Show password
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy}>{registering ? "Register" : "Log in"}</button>
        <button type="button" className="secondary" onClick={change}>
          {registering ? "I already have a password" : "I am a new customer"}
        </button>
      </form>
    </>
  );
}
