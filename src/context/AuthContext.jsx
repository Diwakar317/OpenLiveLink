import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { AuthContext } from './useAuth';
import { clearSessionCaches } from '../utils/queryCache';

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Get initial session
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setSession(session);
        setUser(session?.user ?? null);
      })
      .catch(() => {
        setSession(null);
        setUser(null);
      })
      .finally(() => {
        setLoading(false);
      });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) clearSessionCaches();
      setSession(session);
      setUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signOut = () => {
    clearSessionCaches();
    return supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{ session, user, signOut, loading }}>
      {loading ? (
        <div
          className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center gap-3 p-4"
          role="status"
          aria-live="polite"
        >
          <span className="text-2xl font-black tracking-tight text-slate-900">
            OpenLiveLink<span className="text-yellow-500">.</span>
          </span>
          <div className="w-6 h-6 rounded-full border-2 border-slate-300 border-t-yellow-500 animate-spin" />
          <span className="text-xs font-medium text-slate-600">Checking session...</span>
        </div>
      ) : (
        children
      )}
    </AuthContext.Provider>
  );
};
