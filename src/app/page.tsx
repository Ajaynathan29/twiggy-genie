"use client";
import { useCallback, useEffect, useState } from "react";
import { Auth, ProfileForm } from "./account";
import { Logo } from "./art";
import { api, type User, type Profile } from "./client";
import Workspace from "./workspace";

export default function Home() {
  const [user, setUser] = useState<User | null>(),
    [profile, setProfile] = useState<Profile | null>(),
    [error, setError] = useState("");
  const restore = useCallback(async (account?: User) => {
    setError("");
    try {
      const current = account ?? (await api<{ user: User } | null>("auth/get-session"))?.user;
      if (current) setProfile((await api<{ profile: Profile | null }>("profile")).profile);
      setUser(current ?? null);
    } catch {
      setError("We couldn’t load your account. Check your connection.");
    }
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => void restore(), 0);
    return () => clearTimeout(timer);
  }, [restore]);
  async function logout() {
    try {
      await api("auth/sign-out", "POST", {});
      setUser(null);
      setProfile(undefined);
    } catch {
      setError("Sign out failed. Please check your connection.");
    }
  }
  if (error || user === undefined)
    return (
      <main className="center">
        <Logo />
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button className="outline" onClick={() => restore()}>
              Retry
            </button>
          </>
        ) : (
          <div className="skeleton" aria-label="Restoring session" />
        )}
      </main>
    );
  if (!user) return <Auth onUser={restore} />;
  if (!profile)
    return (
      <main className="onboard">
        <div>
          <div className="between">
            <Logo />
            <button onClick={logout}>Sign out</button>
          </div>
          <ProfileForm onSave={setProfile} />
        </div>
      </main>
    );
  return <Workspace key={user.id} user={user} profile={profile} save={setProfile} logout={logout} />;
}
