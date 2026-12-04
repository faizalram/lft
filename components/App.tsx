"use client";

import { useCallback, useEffect, useState } from "react";
import type { Lift } from "@/lib/analysis/types";
import { api, ApiError } from "@/lib/client";
import Auth from "./Auth";
import History from "./History";
import Home from "./Home";
import NewSet from "./NewSet";
import Profile from "./Profile";
import SetView from "./SetView";

export type User = { id: string; name: string; heightCm: number | null };

type Screen =
  | { name: "home" }
  | { name: "new"; lift: Lift }
  | { name: "history" }
  | { name: "set"; id: string; from: "home" | "history" }
  | { name: "profile" };

export default function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [screen, setScreen] = useState<Screen>({ name: "home" });
  const [error, setError] = useState("");

  const loadUser = useCallback(async () => {
    try {
      const { user } = await api<{ user: User }>("/api/me");
      setUser(user);
      setError("");
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else setError(e instanceof Error ? e.message : "Tidak bisa memuat akun.");
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [screen]);

  if (user === undefined) {
    return (
      <main className="shell center">
        {error ? (
          <>
            <p className="error">{error}</p>
            <button className="btn" onClick={loadUser}>
              Coba lagi
            </button>
          </>
        ) : (
          <p className="muted">Memuat…</p>
        )}
      </main>
    );
  }

  if (user === null) return <Auth onSignedIn={loadUser} />;

  if (screen.name === "new") {
    return (
      <NewSet
        lift={screen.lift}
        user={user}
        onUser={setUser}
        onExit={() => setScreen({ name: "home" })}
        onHistory={() => setScreen({ name: "history" })}
      />
    );
  }

  if (screen.name === "set") {
    return <SetView id={screen.id} onBack={() => setScreen(screen.from === "home" ? { name: "home" } : { name: "history" })} />;
  }

  const tab = screen.name;
  return (
    <>
      {tab === "home" && (
        <Home
          user={user}
          onStart={(lift) => setScreen({ name: "new", lift })}
          onOpen={(id) => setScreen({ name: "set", id, from: "home" })}
          onAll={() => setScreen({ name: "history" })}
        />
      )}
      {tab === "history" && <History onOpen={(id) => setScreen({ name: "set", id, from: "history" })} />}
      {tab === "profile" && <Profile user={user} onUser={setUser} onSignedOut={() => setUser(null)} />}

      <nav className="tabbar" aria-label="Menu utama">
        {(
          [
            ["home", "Analisis"],
            ["history", "Riwayat"],
            ["profile", "Profil"],
          ] as const
        ).map(([name, label]) => (
          <button key={name} className={tab === name ? "tab on" : "tab"} aria-current={tab === name ? "page" : undefined} onClick={() => setScreen(name === "home" ? { name: "home" } : name === "history" ? { name: "history" } : { name: "profile" })}>
            {label}
          </button>
        ))}
      </nav>
    </>
  );
}
