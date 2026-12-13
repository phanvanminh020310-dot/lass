"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Toaster } from "sonner";
import { apiFetch, getStoredToken, setStoredToken } from "./api";

export interface SessionUser {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: string;
  readonly defaultCompanyId: string | null;
  readonly defaultSiteId: string | null;
}

export interface SessionCompany {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface SessionSite {
  readonly id: string;
  readonly companyId: string;
  readonly code: string;
  readonly name: string;
}

interface LoginResponse {
  readonly token: string;
  readonly user: SessionUser;
  readonly companies: readonly SessionCompany[];
  readonly sites: readonly SessionSite[];
}

interface ContextResponse {
  readonly user: SessionUser;
  readonly companies: readonly SessionCompany[];
  readonly sites: readonly SessionSite[];
}

interface SessionContextValue {
  readonly ready: boolean;
  readonly token: string | null;
  readonly user: SessionUser | null;
  readonly companies: readonly SessionCompany[];
  readonly sites: readonly SessionSite[];
  readonly activeCompanyId: string;
  readonly activeSiteId: string;
  setActiveCompanyId: (id: string) => void;
  setActiveSiteId: (id: string) => void;
  login: (email: string, tenantSlug?: string) => Promise<void>;
  logout: () => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const SITE_STORAGE_KEY = "lass_active_site_id";
const COMPANY_STORAGE_KEY = "lass_active_company_id";

function SessionProviderInner({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [companies, setCompanies] = useState<readonly SessionCompany[]>([]);
  const [sites, setSites] = useState<readonly SessionSite[]>([]);
  const [activeCompanyId, setActiveCompanyIdState] = useState<string>("");
  const [activeSiteId, setActiveSiteIdState] = useState<string>("");

  const setActiveCompanyId = useCallback((id: string) => {
    setActiveCompanyIdState(id);
    if (typeof window !== "undefined") window.localStorage.setItem(COMPANY_STORAGE_KEY, id);
  }, []);

  const setActiveSiteId = useCallback((id: string) => {
    setActiveSiteIdState(id);
    if (typeof window !== "undefined") window.localStorage.setItem(SITE_STORAGE_KEY, id);
  }, []);

  useEffect(() => {
    const existing = getStoredToken();
    if (!existing) {
      setReady(true);
      return;
    }
    setToken(existing);
    apiFetch<ContextResponse>("/api/v1/context")
      .then((res) => {
        setUser(res.data.user);
        setCompanies(res.data.companies);
        setSites(res.data.sites);
        const savedCompany = window.localStorage.getItem(COMPANY_STORAGE_KEY) ?? "";
        const savedSite = window.localStorage.getItem(SITE_STORAGE_KEY) ?? "";
        setActiveCompanyIdState(savedCompany);
        setActiveSiteIdState(savedSite);
      })
      .catch(() => {
        setStoredToken(null);
        setToken(null);
        setUser(null);
      })
      .finally(() => setReady(true));
  }, []);

  const login = useCallback(async (email: string, tenantSlug: string = "lass-demo") => {
    const res = await apiFetch<LoginResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, tenantSlug }),
    });
    setStoredToken(res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
    setCompanies(res.data.companies);
    setSites(res.data.sites);
    setActiveCompanyIdState("");
    setActiveSiteIdState("");
    window.localStorage.removeItem(COMPANY_STORAGE_KEY);
    window.localStorage.removeItem(SITE_STORAGE_KEY);
  }, []);

  const logout = useCallback(() => {
    setStoredToken(null);
    setToken(null);
    setUser(null);
    setCompanies([]);
    setSites([]);
    setActiveCompanyIdState("");
    setActiveSiteIdState("");
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      ready,
      token,
      user,
      companies,
      sites,
      activeCompanyId,
      activeSiteId,
      setActiveCompanyId,
      setActiveSiteId,
      login,
      logout,
    }),
    [
      ready,
      token,
      user,
      companies,
      sites,
      activeCompanyId,
      activeSiteId,
      setActiveCompanyId,
      setActiveSiteId,
      login,
      logout,
    ],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within AppProviders");
  return ctx;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: false,
            staleTime: 10_000,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <NuqsAdapter>
        <SessionProviderInner>
          {children}
          <Toaster position="bottom-right" richColors closeButton />
        </SessionProviderInner>
      </NuqsAdapter>
    </QueryClientProvider>
  );
}
