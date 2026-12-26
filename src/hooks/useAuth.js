import { createContext, createElement, useContext, useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { isPageUnloading } from "../utils/pageLifecycle";
import { REMEMBERED_BOWLS_KEY, forgetReadout } from "../utils/rememberedReadouts";

// Custom hook to manage Supabase authentication state
// Handles session retrieval, auth state changes, and login/logout helpers

// Note: Supabase stores authenticated users in `auth.users`.
// Our app stores user preferences and app-specific data in `public.profiles`.
// We keep a `profiles` row in sync by upserting it whenever a session/user is available.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  // Ensure an app-level profile row exists for the signed-in user.
  // This is a lightweight safety net; the best long-term solution is a DB trigger.
  const ensureProfile = async (user) => {
    if (!user) return;

    const { error } = await supabase
      .from("profiles")
      .upsert(
        {
          id: user.id,
          email: user.email ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

    if (error && !isPageUnloading()) {
      console.error("[useAuth.ensureProfile] Failed to upsert profile", error);
    }
  };

  // On mount:
  // 1. Fetch the current session (if user is already logged in)
  // 2. Subscribe to auth state changes (login, logout, token refresh)
  useEffect(() => {
    // Get the current session from Supabase.
    // IMPORTANT: always flip loading off, even if profile upsert fails.
    (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();

        if (error && !isPageUnloading()) {
          console.error("[useAuth] Failed to get session", error);
        }

        setSession(data?.session ?? null);

        // Fire-and-forget profile upsert; do not block the UI on this.
        ensureProfile(data?.session?.user).catch((err) => {
          if (!isPageUnloading()) console.error("[useAuth.ensureProfile] Unexpected error", err);
        });
      } catch (err) {
        if (!isPageUnloading()) console.error("[useAuth] Unexpected error while getting session", err);
        setSession(null);
      } finally {
        setLoading(false);
      }
    })();

    // Listen for authentication state changes
    const { data: listener } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        setSession(session);

        // If we get any auth event, we definitely have an answer about auth state.
        setLoading(false);

        // Keep profile row in sync on sign-in and token refresh.
        if (
          event === "SIGNED_IN" ||
          event === "TOKEN_REFRESHED" ||
          event === "USER_UPDATED"
        ) {
          // Do not block UI updates on this.
          ensureProfile(session?.user).catch((err) => {
            console.error("[useAuth.ensureProfile] Unexpected error", err);
          });
        }
      }
    );

    // Cleanup subscription when component unmounts
    return () => {
      try {
        listener?.subscription?.unsubscribe();
      } catch (err) {
        console.error("[useAuth] Failed to unsubscribe auth listener", err);
      }
    };
  }, []);

  // Email a sign-in link and code (the code needs {{ .Token }} in the template)
  const signIn = async (email, redirectTo = window.location.origin) => {
    return await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: redirectTo,
      },
    });
  };

  // The same email carries a code as well as the link. An iPhone or iPad opens
  // the link in Safari, never in a home-screen app, and the two keep separate
  // sessions -- so typing the code is the only way to sign that app in.
  const verifyEmailCode = async (email, token) => {
    return await supabase.auth.verifyOtp({ email, token, type: "email" });
  };

  // Complete a server-approved TV pairing inside the television's own browser
  // context so its persisted Supabase session never needs to pass through the
  // phone or desktop that approved it.
  const completeTvPairing = async (tokenHash, verificationType = "magiclink") => {
    return await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: verificationType,
    });
  };

  // Log the user out and clear session.
  // Return the Supabase response so callers can check for errors.
  const signOut = async () => {
    const res = await supabase.auth.signOut();
    // Bowl names are kept for a quicker next launch; signing out ends that.
    forgetReadout(REMEMBERED_BOWLS_KEY);

    // Clear local session immediately (onAuthStateChange should also fire).
    setSession(null);

    return res;
  };

  // A shared television must not revoke the phone's or other TVs' sessions.
  const signOutThisDevice = async () => {
    const res = await supabase.auth.signOut({ scope: "local" });
    if (!res.error) setSession(null);
    return res;
  };

  const value = useMemo(
    () => ({ session, loading, signIn, verifyEmailCode, completeTvPairing, signOut, signOutThisDevice }),
    [session, loading]
  );

  return createElement(AuthContext.Provider, { value }, children);
}

export default function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
