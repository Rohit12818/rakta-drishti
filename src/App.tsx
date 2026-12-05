import React, { useState, useEffect } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { legacyDemoEmail, trainingUser, trainingRecordsKey } from "./utils/training";
import { auth } from "./auth";
import AshaAuth from "./components/AshaAuth";

const AshaDashboard = React.lazy(() => import("./components/AshaDashboard"));

export default function App() {
  const [user, setUser] = useState<{ uid: string; email: string | null } | null>(null);
  const [loading, setLoading] = useState(true);

  const [training, setTraining] = useState(() => sessionStorage.getItem("rakta_drishti_demo") === "true");

  useEffect(() => onAuthStateChanged(auth, (account) => {
    if (account?.email?.toLowerCase() === legacyDemoEmail) {
      void signOut(auth);
      setUser(null);
    } else {
      setUser(account ? { uid: account.uid, email: account.email } : null);
    }
    setLoading(false);
  }), []);

  const enterTraining = () => {
    sessionStorage.setItem("rakta_drishti_demo", "true");
    setTraining(true);
  };

  const handleLogout = async () => {
    await signOut(auth);
    sessionStorage.removeItem("rakta_drishti_demo");
    sessionStorage.removeItem(trainingRecordsKey);
    setTraining(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-center">
        <div className="bg-white border-4 border-black p-8 shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] rounded-none flex flex-col items-center max-w-sm w-full gap-5">
          <div className="h-10 w-10 border-4 border-black border-t-red-600 rounded-full animate-spin"></div>
          <div>
            <span className="text-[10px] font-mono font-black uppercase text-slate-500 tracking-widest block mb-1">Authenticating Client Portal</span>
            <p className="font-display font-black text-slate-955 uppercase tracking-tighter text-sm">
              Loading Rakta Drishti ...
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="App selection:bg-red-500/10 selection:text-red-700">
      {training || user ? (
        <React.Suspense fallback={<p role="status" className="p-6">Loading dashboard…</p>}>
          <AshaDashboard key={training ? trainingUser.uid : user.uid} training={training}
            user={training ? trainingUser : user} onLogout={handleLogout} />
        </React.Suspense>
      ) : (
        <AshaAuth onDemoMode={enterTraining} />
      )}
    </div>
  );
}
