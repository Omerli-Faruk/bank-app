// An in-browser stand-in for both backends, used by `npm run dev:fake`.
// It follows docs/api.md closely enough to work on the screens. Data lives in localStorage.

import type { Kind } from "./api";
import { fromCents, toCents } from "./money";

type FakeUser = { id: number; name: string; email: string; password: string; is_admin: boolean };
type FakeAccount = { id: number; user_id: number | null; created_at: string };
type FakeTransaction = {
  id: number;
  kind: Kind;
  from_account_id: number;
  to_account_id: number;
  amount: string;
  created_at: string;
  created_by: number;
  key: string;
};
type FakeEntry = { id: number; transaction_id: number; account_id: number; amount: string };
type State = {
  users: FakeUser[];
  accounts: FakeAccount[];
  transactions: FakeTransaction[];
  entries: FakeEntry[];
  loggedIn: number | null;
};

const storageKey = "fake-bank-2";
const cashId = 1;

class Failure {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly message: string,
  ) {}
}

const notFound = () => new Failure(404, "not_found", "Not found");
const invalid = (message: string) => new Failure(400, "invalid_input", message);

const timestamp = (date = new Date()) => date.toISOString().replace(/\.\d+Z$/, "Z");

function move(
  state: State,
  kind: Kind,
  from: number,
  to: number,
  amount: string,
  createdBy: number,
  key: string,
  createdAt = timestamp(),
): FakeTransaction {
  const transaction = {
    id: state.transactions.length + 1,
    kind,
    from_account_id: from,
    to_account_id: to,
    amount,
    created_at: createdAt,
    created_by: createdBy,
    key,
  };
  state.transactions.push(transaction);
  for (const [accountId, value] of [
    [from, `-${amount}`],
    [to, amount],
  ] as const) {
    state.entries.push({
      id: state.entries.length + 1,
      transaction_id: transaction.id,
      account_id: accountId,
      amount: value,
    });
  }
  return transaction;
}

function seed(): State {
  const daysAgo = (days: number) => timestamp(new Date(Date.now() - days * 86_400_000));
  const state: State = {
    users: [
      { id: 1, name: "Alice", email: "alice@example.com", password: "password123", is_admin: true },
      { id: 2, name: "Bob", email: "bob@example.com", password: "password123", is_admin: false },
    ],
    accounts: [
      { id: cashId, user_id: null, created_at: daysAgo(40) },
      { id: 2, user_id: 1, created_at: daysAgo(38) },
      { id: 3, user_id: 1, created_at: daysAgo(30) },
      { id: 4, user_id: 2, created_at: daysAgo(35) },
    ],
    transactions: [],
    entries: [],
    loggedIn: null,
  };
  move(state, "deposit", cashId, 2, "18500.00", 1, "seed-1", daysAgo(37));
  move(state, "deposit", cashId, 4, "9200.00", 2, "seed-2", daysAgo(34));
  move(state, "transfer", 2, 3, "6000.00", 1, "seed-3", daysAgo(29));
  move(state, "transfer", 2, 4, "1450.75", 1, "seed-4", daysAgo(21));
  move(state, "transfer", 4, 2, "320.40", 2, "seed-5", daysAgo(12));
  for (let i = 0; i < 24; i++) {
    const day = daysAgo(10 - i * 0.4);
    const key = `seed-daily-${i}`;
    if (i % 5 === 1) move(state, "withdrawal", 2, cashId, "200.00", 1, key, day);
    else if (i % 5 === 3) move(state, "transfer", 4, 2, `${60 + i * 5}.00`, 2, key, day);
    else if (i % 11 === 0) move(state, "deposit", cashId, 2, "500.00", 1, key, day);
    else move(state, "transfer", 2, 4, `${45 + ((i * 37) % 160)}.50`, 1, key, day);
  }
  return state;
}

function load(): State {
  const saved = localStorage.getItem(storageKey);
  return saved ? JSON.parse(saved) : seed();
}

function total(state: State, accountId: number): bigint {
  return state.entries.filter((e) => e.account_id === accountId).reduce((sum, e) => sum + toCents(e.amount), 0n);
}

function parseAmount(value: unknown): string {
  if (typeof value !== "string" || !/^\d{1,7}(\.\d{1,2})?$/.test(value)) {
    throw invalid("Amount must look like 12.50");
  }
  const cents = toCents(value);
  if (cents <= 0n || cents > 100_000_000n) throw invalid("Amount must be above 0 and at most 1000000.00");
  return fromCents(cents);
}

function publicUser(user: FakeUser) {
  return { id: user.id, name: user.name, email: user.email, is_admin: user.is_admin };
}

function publicAccount(state: State, account: FakeAccount) {
  return { id: account.id, balance: fromCents(total(state, account.id)), created_at: account.created_at };
}

function publicTransaction({ created_by: _createdBy, key: _key, ...transaction }: FakeTransaction) {
  return transaction;
}

function paginate<T extends { id: number }>(rows: T[], query: URLSearchParams) {
  const limit = Number(query.get("limit") ?? 20);
  const before = Number(query.get("before") ?? Infinity);
  const rest = rows.filter((row) => row.id < before).sort((a, b) => b.id - a.id);
  const page = rest.slice(0, limit);
  return { page, next: rest.length > limit ? page[page.length - 1].id : null };
}

function pay(
  state: State,
  user: FakeUser,
  key: string | null,
  kind: Kind,
  from: number,
  to: number,
  amount: string,
): [number, unknown] {
  if (!key) throw invalid("Idempotency-Key header is required");
  const earlier = state.transactions.find((t) => t.created_by === user.id && t.key === key);
  if (earlier) {
    const same =
      earlier.kind === kind &&
      earlier.from_account_id === from &&
      earlier.to_account_id === to &&
      earlier.amount === amount;
    if (!same) throw new Failure(409, "idempotency_key_reused", "This key was used for a different payment");
    return [200, publicTransaction(earlier)];
  }
  if (from !== cashId && total(state, from) < toCents(amount)) {
    throw new Failure(422, "insufficient_funds", "Not enough money in the account");
  }
  return [201, publicTransaction(move(state, kind, from, to, amount, user.id, key))];
}

function handle(state: State, method: string, url: URL, headers: Headers, body: Record<string, unknown>): [number, unknown] {
  const route = `${method} ${url.pathname}`;

  if (route === "POST /register") {
    const name = String(body.name ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!name || name.length > 100) throw invalid("Name must be 1 to 100 characters");
    if (!/^[^@]+@[^@]+$/.test(email)) throw invalid("Email is not valid");
    if (/\s/.test(password)) throw invalid("Password must not contain spaces");
    if (password.length < 8) throw invalid("Password must be at least 8 characters");
    if (state.users.some((u) => u.email === email)) {
      throw new Failure(409, "email_taken", "This email is already registered");
    }
    const user = { id: state.users.length + 1, name, email, password, is_admin: false };
    state.users.push(user);
    return [201, publicUser(user)];
  }

  if (route === "POST /login") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const user = state.users.find((u) => u.email === email && u.password === body.password);
    if (!user) throw new Failure(401, "invalid_credentials", "Wrong email or password");
    state.loggedIn = user.id;
    return [200, publicUser(user)];
  }

  const user = state.users.find((u) => u.id === state.loggedIn);
  if (!user) throw new Failure(401, "not_logged_in", "Log in first");
  const ownAccount = (id: number) => {
    const account = state.accounts.find((a) => a.id === id && a.user_id === user.id);
    if (!account) throw notFound();
    return account;
  };

  if (route === "POST /logout") {
    state.loggedIn = null;
    return [204, null];
  }
  if (route === "GET /me") return [200, publicUser(user)];
  if (route === "GET /accounts") {
    return [200, state.accounts.filter((a) => a.user_id === user.id).map((a) => publicAccount(state, a))];
  }
  if (route === "POST /accounts") {
    const account = { id: state.accounts.length + 1, user_id: user.id, created_at: timestamp() };
    state.accounts.push(account);
    return [201, publicAccount(state, account)];
  }

  const accountRoute = /^\/accounts\/(\d+)\/(deposit|withdraw|entries)$/.exec(url.pathname);
  if (accountRoute && method === "POST" && accountRoute[2] === "deposit") {
    const amount = parseAmount(body.amount);
    const account = ownAccount(Number(accountRoute[1]));
    return pay(state, user, headers.get("Idempotency-Key"), "deposit", cashId, account.id, amount);
  }
  if (accountRoute && method === "POST" && accountRoute[2] === "withdraw") {
    const amount = parseAmount(body.amount);
    const account = ownAccount(Number(accountRoute[1]));
    return pay(state, user, headers.get("Idempotency-Key"), "withdrawal", account.id, cashId, amount);
  }
  if (accountRoute && method === "GET" && accountRoute[2] === "entries") {
    const account = ownAccount(Number(accountRoute[1]));
    const { page, next } = paginate(
      state.entries.filter((e) => e.account_id === account.id),
      url.searchParams,
    );
    const entries = page.map((entry) => {
      const transaction = state.transactions.find((t) => t.id === entry.transaction_id)!;
      const { kind, from_account_id: from, to_account_id: to, created_at } = transaction;
      return {
        id: entry.id,
        transaction_id: transaction.id,
        kind,
        other_account_id: from === account.id ? to : from,
        amount: entry.amount,
        created_at,
      };
    });
    return [200, { entries, next_before: next }];
  }

  if (route === "POST /transfers") {
    const amount = parseAmount(body.amount);
    const from = Number(body.from_account_id);
    const to = Number(body.to_account_id);
    ownAccount(from);
    if (from === to) throw new Failure(422, "same_account", "Choose two different accounts");
    if (!state.accounts.some((a) => a.id === to && a.user_id !== null)) throw notFound();
    return pay(state, user, headers.get("Idempotency-Key"), "transfer", from, to, amount);
  }

  if (route === "GET /admin/accounts") {
    if (!user.is_admin) throw new Failure(403, "forbidden", "Admins only");
    const { page, next } = paginate(state.accounts, url.searchParams);
    const accounts = page.map((account) => {
      const balance = fromCents(total(state, account.id));
      return {
        id: account.id,
        kind: account.user_id === null ? "cash" : "customer",
        owner: state.users.find((u) => u.id === account.user_id)?.name ?? null,
        balance,
        entries_total: balance,
      };
    });
    return [200, { ledger_ok: true, accounts, next_before: next }];
  }

  throw notFound();
}

export const fakeFetch: typeof fetch = async (input, init) => {
  await new Promise((resolve) => setTimeout(resolve, 120));

  const url = new URL(String(input), location.origin);
  url.pathname = url.pathname.replace(/^\/(go|py)/, "");
  const body = init?.body ? JSON.parse(String(init.body)) : {};

  const state = load();
  try {
    const [status, data] = handle(state, init?.method ?? "GET", url, new Headers(init?.headers), body);
    localStorage.setItem(storageKey, JSON.stringify(state));
    return status === 204 ? new Response(null, { status }) : Response.json({ data }, { status });
  } catch (error) {
    if (!(error instanceof Failure)) throw error;
    return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
};
