import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, getAuthToken, setAuthToken } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [enrollments, setEnrollments] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setEnrollments([]);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest("/api/auth/me");
      setUser(data.user);
      setEnrollments(data.enrollments || []);
    } catch {
      setAuthToken(null);
      setUser(null);
      setEnrollments([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const login = async ({ identifier, password }) => {
    const data = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { identifier, password },
    });
    setAuthToken(data.token);
    setUser(data.user);
    setEnrollments(data.enrollments || []);
    return data;
  };

  const register = async (payload) => {
    const data = await apiRequest("/api/auth/register", {
      method: "POST",
      body: payload,
    });
    setAuthToken(data.token);
    setUser(data.user);
    setEnrollments(data.enrollments || []);
    return data;
  };

  const completeOnboarding = async (payload) => {
    const data = await apiRequest("/api/auth/complete-onboarding", {
      method: "POST",
      body: payload,
    });
    setUser(data.user);
    setEnrollments(data.enrollments || []);
    return data;
  };

  const logout = () => {
    setAuthToken(null);
    setUser(null);
    setEnrollments([]);
  };

  const syncSessionData = ({ user: nextUser, enrollments: nextEnrollments }) => {
    if (nextUser) setUser(nextUser);
    if (nextEnrollments) setEnrollments(nextEnrollments);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        enrollments,
        loading,
        login,
        register,
        completeOnboarding,
        logout,
        refreshUser: loadMe,
        syncSessionData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
