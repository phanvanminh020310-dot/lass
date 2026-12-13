export interface ApiEnvelopeOk<TData, TMeta = Record<string, unknown>> {
  readonly ok: true;
  readonly data: TData;
  readonly meta?: TMeta;
}

export interface ApiEnvelopeError {
  readonly ok: false;
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly fields?: Record<string, string[]>;
  };
}

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly fields?: Record<string, string[]>;

  constructor(code: string, message: string, status: number, fields?: Record<string, string[]>) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

export const TOKEN_STORAGE_KEY = "lass_auth_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export async function apiFetch<TData, TMeta = Record<string, unknown>>(
  path: string,
  init: RequestInit = {},
): Promise<ApiEnvelopeOk<TData, TMeta>> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token && !headers.has("authorization")) {
    headers.set("authorization", `Bearer ${token}`);
  }
  if (init.body && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  const response = await fetch(path, { ...init, headers });
  const json = (await response.json()) as ApiEnvelopeOk<TData, TMeta> | ApiEnvelopeError;

  if (!response.ok || !json.ok) {
    if (!json.ok) {
      throw new ApiClientError(
        json.error.code,
        json.error.message,
        response.status,
        json.error.fields,
      );
    }
    throw new ApiClientError("INTERNAL", "Yêu cầu máy chủ thất bại.", response.status);
  }

  return json;
}
