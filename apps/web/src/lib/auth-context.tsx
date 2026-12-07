'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { UserRole } from '@nestmate/shared';
import { apiFetch, setCsrfToken } from './api';

export interface AuthUser {
  id: string;
  email: string;
  phone: string | null;
  fullName: string;
  role: UserRole;
  status: string;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  mustChangePassword?: boolean;
  mfaRecommended?: boolean;
  studentProfile?: {
    collegeName: string | null;
    courseYear: string | null;
    preferredLocalitiesJson: string[] | null;
    budgetMinInr: string | null;
    budgetMaxInr: string | null;
    bio: string | null;
    emergencyContactName: string | null;
    emergencyContactRelation: string | null;
  } | null;
  ownerProfile?: {
    displayName: string;
    bio: string | null;
    addressLine: string | null;
    locality: string | null;
    verificationStatus: string;
    allowPhoneDisclosureOnConfirmation: boolean;
  } | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  refreshUser: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const data = await apiFetch<{ user: AuthUser; csrfToken: string }>(
        '/auth/me',
      );
      setCsrfToken(data.csrfToken);
      setUser(data.user);
    } catch {
      setCsrfToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } finally {
      setCsrfToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  return (
    <AuthContext.Provider value={{ user, loading, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
