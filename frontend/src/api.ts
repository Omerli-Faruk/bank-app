export type Backend = "go" | "py";

export const backendNames: Record<Backend, string> = { go: "Go", py: "Python" };

/** The backends this build can talk to. VITE_BACKENDS=go turns the Python button off. */
export const backends = ["go", "py"].filter((name) =>
  (import.meta.env.VITE_BACKENDS ?? "go,py").split(",").includes(name),
) as Backend[];

export type User = { id: number; name: string; email: string; is_admin: boolean };
export type Account = { id: number; balance: string; created_at: string };
export type Kind = "deposit" | "withdrawal" | "transfer";
export type Transaction = {
  id: number;
  kind: Kind;
  from_account_id: number;
  to_account_id: number;
  amount: string;
  created_at: string;
};
export type Entry = {
  id: number;
  transaction_id: number;
  kind: Kind;
  other_account_id: number;
  amount: string;
  created_at: string;
};
export type EntryPage = { entries: Entry[]; next_before: number | null };
export type AdminAccount = {
  id: number;
  kind: "customer" | "cash";
  owner: string | null;
  balance: string;
  entries_total: string;
};
export type AdminPage = { ledger_ok: boolean; accounts: AdminAccount[]; next_before: number | null };

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export type RequestRecord = {
  id: number;
  backend: Backend;
  method: string;
  path: string;
  status: number | null;
  ms: number;
};

type Options = { body?: unknown; idempotencyKey?: string };

export const isFake = import.meta.env.MODE === "fake";

const send: typeof fetch = isFake ? (await import("./fake")).fakeFetch : (...args) => fetch(...args);

const requestListeners = new Set<(record: RequestRecord) => void>();
const logoutListeners = new Set<() => void>();
let requestCount = 0;

export function onRequest(listener: (record: RequestRecord) => void) {
  requestListeners.add(listener);
  return () => void requestListeners.delete(listener);
}

/** Runs when a backend says that the session is missing or has expired. */
export function onLoggedOut(listener: () => void) {
  logoutListeners.add(listener);
  return () => void logoutListeners.delete(listener);
}

async function request<T>(backend: Backend, method: string, path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  const started = performance.now();
  const record = (status: number | null) => {
    const entry = { id: ++requestCount, backend, method, path, status, ms: Math.round(performance.now() - started) };
    requestListeners.forEach((listener) => listener(entry));
  };
  const unreachable = () =>
    new ApiError("unreachable", `The ${backendNames[backend]} backend did not answer. Check that it is running.`);

  let response: Response;
  let text: string;
  try {
    response = await send(`/${backend}${path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    text = await response.text();
  } catch {
    record(null);
    throw unreachable();
  }
  record(response.status);

  if (response.status === 204) return undefined as T;

  let body: { data?: T; error?: { code: string; message: string } };
  try {
    body = JSON.parse(text);
  } catch {
    throw unreachable();
  }
  if (response.ok) return body.data as T;

  const error = new ApiError(body.error?.code ?? "internal", body.error?.message ?? "Something went wrong.");
  if (error.code === "not_logged_in") logoutListeners.forEach((listener) => listener());
  throw error;
}

function page(before: number | null, limit = 20) {
  return before === null ? `?limit=${limit}` : `?limit=${limit}&before=${before}`;
}

export function createApi(backend: Backend) {
  const get = <T>(path: string) => request<T>(backend, "GET", path);
  const post = <T>(path: string, options?: Options) => request<T>(backend, "POST", path, options);

  return {
    backend,
    me: () => get<User>("/me"),
    register: (name: string, email: string, password: string) =>
      post<User>("/register", { body: { name, email, password } }),
    login: (email: string, password: string) => post<User>("/login", { body: { email, password } }),
    logout: () => post<void>("/logout"),
    accounts: () => get<Account[]>("/accounts"),
    openAccount: () => post<Account>("/accounts"),
    deposit: (accountId: number, amount: string, idempotencyKey: string) =>
      post<Transaction>(`/accounts/${accountId}/deposit`, { body: { amount }, idempotencyKey }),
    withdraw: (accountId: number, amount: string, idempotencyKey: string) =>
      post<Transaction>(`/accounts/${accountId}/withdraw`, { body: { amount }, idempotencyKey }),
    entries: (accountId: number, before: number | null, limit?: number) =>
      get<EntryPage>(`/accounts/${accountId}/entries${page(before, limit)}`),
    transfer: (from: number, to: number, amount: string, idempotencyKey: string) =>
      post<Transaction>("/transfers", {
        body: { from_account_id: from, to_account_id: to, amount },
        idempotencyKey,
      }),
    adminAccounts: (before: number | null) => get<AdminPage>(`/admin/accounts${page(before)}`),
  };
}

export type Api = ReturnType<typeof createApi>;
