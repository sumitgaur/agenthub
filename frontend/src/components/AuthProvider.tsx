"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch, clearTokens, getAccessToken, getRefreshToken, setTokens } from "@/lib/api";
import type { CreatorProfile, User, UserRole } from "@/lib/types";

interface AuthState {
  user: User | null;
  creatorProfile: CreatorProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    role: UserRole;
    creator_display_name?: string;
    organization_name?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [creatorProfile, setCreatorProfile] = useState<CreatorProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setCreatorProfile(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiFetch<{ user: User; creator_profile: CreatorProfile | null }>("/auth/me");
      setUser(data.user);
      setCreatorProfile(data.creator_profile);
    } catch {
      clearTokens();
      setUser(null);
      setCreatorProfile(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{
      access_token: string;
      refresh_token: string;
      user: User;
      creator_profile: CreatorProfile | null;
    }>("/auth/login", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ email, password }),
    });
    setTokens(res.access_token, res.refresh_token);
    setUser(res.user);
    setCreatorProfile(res.creator_profile);
    return res.user;
  };

  const register = async (payload: {
    email: string;
    password: string;
    full_name: string;
    role: UserRole;
    creator_display_name?: string;
    organization_name?: string;
  }) => {
    const res = await apiFetch<{
      access_token: string;
      refresh_token: string;
      user: User;
      creator_profile: CreatorProfile | null;
    }>("/auth/register", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify(payload),
    });
    setTokens(res.access_token, res.refresh_token);
    setUser(res.user);
    setCreatorProfile(res.creator_profile);
    return res.user;
  };

  const logout = async () => {
    const rt = getRefreshToken();
    try {
      if (rt) {
        await apiFetch("/auth/logout", {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({ refresh_token: rt }),
        });
      }
    } catch {
      // ignore
    }
    clearTokens();
    setUser(null);
    setCreatorProfile(null);
  };

  return (
    <AuthContext.Provider value={{ user, creatorProfile, loading, login, register, logout, refreshMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
