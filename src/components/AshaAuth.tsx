import React, { useState } from "react";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider
} from "firebase/auth";
import { auth } from "../auth";
import { Activity, Shield, User, Lock, ArrowRight, Star } from "lucide-react";

interface AshaAuthProps {
  onDemoMode: () => void;
}

export default function AshaAuth({ onDemoMode }: AshaAuthProps) {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      if (isLogin) {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        await createUserWithEmailAndPassword(auth, email, password);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Authentication failed. Please verify credentials.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError("");
    setLoading(true);
    const provider = new GoogleAuthProvider();
    try {
      // Use signInWithPopup which is pre-allowed in AI Studio sandboxes
      await signInWithPopup(auth, provider);
    } catch (err: any) {
      console.error(err);
      setError("Google Login failed: " + (err.message || err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div id="auth-container" className="min-h-screen flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50 bg-[radial-gradient(circle_at_center,rgba(10,92,153,0.04)_0%,transparent_80%)] font-sans">
      <div className="max-w-md w-full mx-auto bg-white p-8 border border-slate-200/80 shadow-[0_12px_40px_rgba(10,92,153,0.05)] rounded-2xl space-y-6">
        
        {/* Branding & Clinic Header */}
        <div className="text-left border-b border-slate-100 pb-5">
          <div className="flex justify-between items-start">
            <div>
              <span className="text-[10px] font-bold tracking-wider uppercase text-clinical-blue mb-1.5 block font-sans">
                National Health Mission Initiative
              </span>
              <h1 className="font-sans font-extrabold text-3xl text-clinical-navy tracking-tight leading-none">
                Rakta<span className="text-clinical-blue">Drishti</span>
              </h1>
            </div>
             <div className="h-11 w-11 bg-clinical-blue/5 border border-clinical-blue/10 rounded-xl flex items-center justify-center shrink-0 shadow-xs">
              <Activity className="h-5 w-5 text-clinical-blue animate-pulse" />
            </div>
          </div>
          <p className="text-xs text-clinical-text-secondary mt-2.5 font-medium leading-relaxed font-sans">
            AI-powered non-invasive screening tool for frontline rural health workers.
          </p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-800 p-3.5 text-xs font-sans font-semibold border border-red-150 rounded-xl" id="auth-error">
            <span className="block font-bold mb-0.5">System Update:</span>
            {error}
          </div>
        )}

        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-4 font-sans">
            <div>
              <label htmlFor="worker-email" className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                ASHA Health Worker Email
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                  <User className="h-4 w-4" />
                </span>
                <input
                  id="worker-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name.asha@health.gov.in"
                  className="w-full pl-10 pr-4 py-3 bg-white border border-slate-250 rounded-xl text-slate-900 text-xs font-sans font-medium focus:outline-none focus:border-clinical-blue focus:ring-2 focus:ring-clinical-blue/10 transition-all placeholder:text-slate-400"
                />
              </div>
            </div>

            <div>
              <label htmlFor="worker-password" className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Secure Password
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
                  <Lock className="h-4 w-4" />
                </span>
                <input
                  id="worker-password"
                  type="password"
                  autoComplete={isLogin ? "current-password" : "new-password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-3 bg-white border border-slate-250 rounded-xl text-slate-900 text-xs font-sans font-medium focus:outline-none focus:border-clinical-blue focus:ring-2 focus:ring-clinical-blue/10 transition-all placeholder:text-slate-400"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-1.5">
            <button
              type="submit"
              disabled={loading}
              id="submit-auth-btn"
              className="w-full py-3.5 bg-clinical-blue text-white text-xs font-bold uppercase tracking-wider hover:bg-clinical-blue/95 transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer rounded-xl disabled:opacity-50 shadow-sm"
            >
              {loading ? "Verifying Credentials..." : isLogin ? "Login to Dashboard" : "Register New Account"}
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleGoogleSignIn}
              id="google-auth-btn"
              className="w-full py-3 bg-white border border-slate-200 text-slate-700 text-xs font-bold uppercase tracking-wider hover:bg-slate-50 transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer rounded-xl shadow-xs"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.77c-.98.66-2.23 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>Sign in with Google</span>
            </button>
          </div>
        </form>

        {/* Form Toggle */}
        <div className="text-center">
          <button
            type="button"
            onClick={() => setIsLogin(!isLogin)}
            className="text-[11px] text-clinical-blue hover:underline font-bold uppercase tracking-wider"
          >
            {isLogin ? "Sign up for a new ASHA account" : "Already have an account? Log in"}
          </button>
        </div>

        {/* Training & Education Center */}
        <div className="border-t border-slate-100 pt-5 mt-2">
          <div className="bg-emerald-50/40 p-4 border border-emerald-100 rounded-xl space-y-3">
            <div className="flex items-center gap-2">
              <Star className="h-4.5 w-4.5 text-amber-500 fill-amber-500 animate-pulse" />
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 font-sans">
                Training & Demo Center
              </span>
            </div>
            <p className="text-[10px] text-slate-500 leading-relaxed font-sans">
              Evaluate with simulated screening logs and learn clinical photo alignment techniques without registering.
            </p>
            <button
              type="button"
              onClick={onDemoMode}
              id="demo-login-btn"
              className="w-full py-2.5 bg-clinical-mint hover:bg-clinical-mint/95 text-white transition-all duration-150 flex items-center justify-center gap-1.5 cursor-pointer text-[11px] font-bold uppercase tracking-wider text-center rounded-lg shadow-xs"
            >
              <span>Enter Training Mode</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
