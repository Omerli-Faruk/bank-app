import { type FormEvent, useState } from "react";
import { type Account, type Api, ApiError } from "./api";
import { useAction, useIdempotencyKey } from "./hooks";
import { amountProblem, cleanAmount, formatMoney, fromCents, toCents } from "./money";

type Mode = "add" | "withdraw" | "send";
type Props = { mode: Mode; api: Api; account: Account; refresh: () => Promise<void> };

const text = {
  add: { title: "Add money", question: "How much do you want to add?", done: "added to your account" },
  withdraw: { title: "Withdraw money", question: "How much do you want to withdraw?", done: "withdrawn" },
  send: { title: "Send money", question: "How much do you want to send?", done: "sent" },
};
const quickAmounts = ["100", "200", "500", "1000"];

export function MoneyPage({ mode, api, account, refresh }: Props) {
  const [step, setStep] = useState<"form" | "check" | "done">("form");
  const [to, setTo] = useState("");
  const [input, setInput] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [balanceIsNew, setBalanceIsNew] = useState(false);
  const key = useIdempotencyKey();
  const { busy, error, run } = useAction();

  const amount = cleanAmount(input);
  const invalid = amountProblem(amount);
  const shownAmount = invalid === null ? formatMoney(fromCents(toCents(amount))) : "";

  /** A changed field makes it a different payment, so it gets a new key. */
  function change(set: (value: string) => void, value: string) {
    set(value);
    setProblem(null);
    key.renew();
  }

  function send() {
    if (mode === "add") return api.deposit(account.id, amount, key.current());
    if (mode === "withdraw") return api.withdraw(account.id, amount, key.current());
    return api.transfer(account.id, Number(to), amount, key.current());
  }

  function pay() {
    run(async () => {
      try {
        await send();
      } catch (reason) {
        if (reason instanceof ApiError && ["insufficient_funds", "not_found", "same_account"].includes(reason.code)) {
          setStep("form");
          setProblem(
            {
              insufficient_funds: `You do not have enough money. You have ${formatMoney(account.balance)}.`,
              not_found: `There is no account number ${to}. Please check the number.`,
              same_account: "This is your own account number. Write the number of the other person.",
            }[reason.code]!,
          );
          return;
        }
        throw reason;
      }
      key.renew();
      setStep("done");
      // The payment is finished. A failed refresh only hides the new balance.
      await refresh().then(
        () => setBalanceIsNew(true),
        () => {},
      );
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (invalid !== null) return setProblem(invalid);
    if (mode === "send") return setStep("check");
    pay();
  }

  if (step === "done") {
    return (
      <div role="status" className="center">
        <h1>Done</h1>
        <p className="result">
          {shownAmount} {text[mode].done}
          {mode === "send" && ` to account ${to}`}.
        </p>
        {balanceIsNew && (
          <p>
            You now have <strong>{formatMoney(account.balance)}</strong>.
          </p>
        )}
        <a className="button" href="#/">
          Back to my account
        </a>
      </div>
    );
  }

  if (step === "check") {
    return (
      <>
        <h1>Is this correct?</h1>
        <dl>
          <dt>You send</dt>
          <dd>{shownAmount}</dd>
          <dt>To account number</dt>
          <dd>{to}</dd>
        </dl>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="button" disabled={busy} onClick={pay}>
          Yes, send
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setStep("form")}>
          No, go back
        </button>
      </>
    );
  }

  return (
    <>
      <a className="back" href="#/">
        Back
      </a>
      <h1>{text[mode].title}</h1>
      <p>You have {formatMoney(account.balance)}.</p>
      <form onSubmit={submit}>
        {mode === "send" && (
          <label>
            Account number of the other person
            <input
              inputMode="numeric"
              pattern="[0-9]+"
              title="Only numbers"
              value={to}
              onChange={(e) => change(setTo, e.target.value)}
              required
            />
          </label>
        )}
        <label>
          {text[mode].question}
          <span className="money">
            <input
              inputMode="decimal"
              value={input}
              onChange={(e) => change(setInput, e.target.value)}
              required
            />
            TL
          </span>
        </label>
        <div className="choices" role="group" aria-label="Common amounts">
          {quickAmounts.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={amount === value}
              onClick={() => change(setInput, value)}
            >
              {value} TL
            </button>
          ))}
        </div>
        {(problem ?? error) && (
          <p className="error" role="alert">
            {problem ?? error}
          </p>
        )}
        <button disabled={busy}>{mode === "send" ? "Continue" : text[mode].title}</button>
      </form>
    </>
  );
}
