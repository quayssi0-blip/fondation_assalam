"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { createClient } from "@/utils/supabase/client";

const AuthContext = createContext();

const supabase = createClient();
const validAdminRoles = new Set([
  "super_admin",
  "content_manager",
  "messages_manager",
  "admin",
]);

export function AuthProvider({ children }) {
  const [currentAdmin, setCurrentAdmin] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAdminData = useCallback(async (accessToken) => {
    try {
      if (!accessToken) return null;
      const response = await fetch("/api/admin/session", {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          await supabase.auth.signOut();
        }
        setCurrentAdmin(null);
        return null;
      }

      const { admin: adminData } = await response.json();
      if (!adminData || !validAdminRoles.has(adminData.role)) {
        await supabase.auth.signOut();
        setCurrentAdmin(null);
        return null;
      }

      setCurrentAdmin(adminData);
      return adminData;
    } catch (error) {
      console.error("Error loading admin data:", error);
      setCurrentAdmin(null);
      return null;
    }
  }, []);

  const checkUser = useCallback(async () => {
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();
      if (error) throw error;
      if (session?.user) await loadAdminData(session.access_token);
      else setCurrentAdmin(null);
    } catch (error) {
      console.error("Error checking auth session:", error);
      setCurrentAdmin(null);
    } finally {
      setLoading(false);
    }
  }, [loadAdminData]);

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (!session?.user) {
        setCurrentAdmin(null);
        setLoading(false);
        return;
      }

      // Defer Supabase queries until the auth callback has released its lock.
      Promise.resolve().then(async () => {
        if (!active) return;
        await loadAdminData(session.access_token);
        if (active) setLoading(false);
      });
    });

    checkUser();
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [checkUser, loadAdminData]);

  const login = async (email, password) => {
    setLoading(true);
    try {
      // First authenticate with Supabase Auth
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (authError) throw authError;

      // Verify membership and role server-side with the signed access token.
      const adminData = await loadAdminData(authData.session.access_token);
      if (!adminData) {
        await supabase.auth.signOut();
        throw new Error("Access denied. Admin privileges required.");
      }
      return { success: true };
    } catch (error) {
      setCurrentAdmin(null);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const logout = async () => {
    setLoading(true);
    try {
      await supabase.auth.signOut();
      setCurrentAdmin(null);
    } catch (error) {
      console.error("Error during logout:", error);
    } finally {
      setLoading(false);
    }
  };

  const value = {
    currentAdmin,
    loading,
    login,
    logout,
    isAuthenticated: !!currentAdmin,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
