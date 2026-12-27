import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Leaf,
  Mail,
  LockKeyhole,
  UserRound,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { Genie, Logo } from "./art";
import { api, diets, label, HttpError, type User, type Profile } from "./client";

export function Auth({ onUser }: { onUser: (u: User) => void }) {
  const [join, setJoin] = useState(false),
    [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError("");
    try {
      const result = await api<{ user: User }>(
        "auth/" + (join ? "sign-up" : "sign-in") + "/email",
        "POST",
        data,
      );
      onUser(result.user);
    } catch (e) {
      setError(
        e instanceof HttpError && e.status === 429
          ? e.message
          : e instanceof TypeError
            ? "Connection failed. Please try again."
            : join
              ? "Couldn’t create your account. Check your email or try signing in."
              : "Check your email and password, then try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth">
      <section className="illustration">
        <Logo />
        <div>
          <Genie />
          <h1>
            Good food starts
            <br />
            with a <em>chat.</em>
          </h1>
          <p>
            Tell Genie what you’re craving. Get local picks
            <br className="wide" /> that fit your taste, time and budget.
          </p>
        </div>
        <small>
          <ShieldCheck /> Simulated orders · No real payments
        </small>
      </section>
      <section className="login">
        <form onSubmit={submit}>
          <div className="compact">
            <Logo />
          </div>
          <h2>{join ? "Create your account" : "Welcome back"}</h2>
          <p>
            {join ? "Set up your own food assistant in a minute." : "Sign in to continue to Twiggy Genie."}
          </p>
          {join && (
            <label>
              Full name
              <span className="field">
                <UserRound />
                <input name="name" placeholder="Your name" required autoComplete="name" maxLength={100} />
              </span>
            </label>
          )}
          <label>
            Email address
            <span className="field">
              <Mail />
              <input
                name="email"
                type="email"
                placeholder="you@example.com"
                required
                autoComplete="email"
                maxLength={254}
              />
            </span>
          </label>
          <label>
            Password
            <span className="field">
              <LockKeyhole />
              <input
                name="password"
                type={show ? "text" : "password"}
                placeholder={join ? "At least 12 characters" : "Enter your password"}
                minLength={join ? 12 : 1}
                maxLength={128}
                required
                autoComplete={join ? "new-password" : "current-password"}
              />
              <button
                type="button"
                className="icon"
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </span>
          </label>
          {error && (
            <p className="warn" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "Please wait…" : join ? "Create account" : "Sign in"} <ArrowRight />
          </button>
          <div className="switch">
            {join ? "Already have an account?" : "New to Twiggy Genie?"}{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setJoin(!join);
                setError("");
                setShow(false);
              }}
            >
              {join ? "Sign in" : "Create account"}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
const cities: Record<string, number[]> = {
  Bengaluru: [12.9716, 77.5946],
  Mumbai: [19.076, 72.8777],
  Delhi: [28.6139, 77.209],
  Hyderabad: [17.385, 78.4867],
  Chennai: [13.0827, 80.2707],
  Pune: [18.5204, 73.8567],
};
export function ProfileForm({ initial, onSave }: { initial?: Profile; onSave: (p: Profile) => void }) {
  const [diet, setDiet] = useState(initial?.diet ?? "veg"),
    [avoid, setAvoid] = useState(initial?.allergens ?? []),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget),
      city = String(form.get("city"));
    const [latitude, longitude] =
      initial?.city === city ? [initial.latitude, initial.longitude] : cities[city];
    setBusy(true);
    setError("");
    try {
      const { profile } = await api<{ profile: Profile }>("profile", "PUT", {
        city,
        latitude,
        longitude,
        address: form.get("address"),
        default_budget_paise: Math.round(Number(form.get("budget")) * 100),
        allergens: avoid,
        diet,
      });
      onSave(profile);
    } catch {
      setError("Couldn’t save your profile. Check your address and budget and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="profile">
      {!initial && (
        <>
          <h2>Let’s get to know you</h2>
          <p>Genie uses these preferences for every order.</p>
        </>
      )}
      <div className="pair">
        <label>
          City
          <select name="city" defaultValue={initial?.city}>
            {Object.keys(cities).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Budget (₹)
          <input
            type="number"
            min="0"
            max="21474836.47"
            step=".01"
            name="budget"
            required
            defaultValue={(initial?.default_budget_paise ?? 50000) / 100}
          />
        </label>
      </div>
      <label>
        Delivery address
        <input
          name="address"
          placeholder="Flat, street and neighbourhood"
          required
          maxLength={500}
          defaultValue={initial?.address ?? ""}
        />
      </label>
      <small>
        <MapPin /> Delivery times use simulated city coordinates.
      </small>
      <fieldset>
        <legend>Dietary preference</legend>
        <div className="chips">
          {Object.entries(diets).map(([key, name]) => (
            <button key={key} type="button" aria-pressed={diet === key} onClick={() => setDiet(key)}>
              {diet === key && <Check />}
              {name}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>
          Allergens to avoid <span>· Optional</span>
        </legend>
        <div className="chips">
          {["peanut", "tree_nut", "dairy", "egg", "gluten", "soy", "shellfish"].map((a) => (
            <button
              type="button"
              aria-pressed={avoid.includes(a)}
              key={a}
              onClick={() => setAvoid(avoid.includes(a) ? avoid.filter((x) => x !== a) : [...avoid, a])}
            >
              {avoid.includes(a) && <Check />}
              {label(a)}
            </button>
          ))}
        </div>
      </fieldset>
      <small>
        <Leaf />{" "}
        {initial
          ? "Changes can affect cart eligibility. Review checkout again."
          : "Genie checks listed allergens. Cross-contact is possible."}
      </small>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : initial ? "Save preferences" : "Start chatting"}
        <ArrowRight />
      </button>
    </form>
  );
}
