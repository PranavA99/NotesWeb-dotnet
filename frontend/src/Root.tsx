import { useState } from "react";
import App from "./App";
import { api } from "./api";

export default function Root() {
  const [token, setToken] = useState(localStorage.getItem("token"));
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  if (token) return <App onLogout={() => { localStorage.removeItem("token"); setPassword(""); setToken(null); }} />;

  async function submit(e: { preventDefault(): void }) {
    e.preventDefault();
    try {
      const { token } = await api.auth(mode, email, password);
      localStorage.setItem("token", token);
      setError("");
      setToken(token);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const action = mode === "login" ? "Log in" : "Create account";
  const field = "w-full rounded-md border border-slate-300 bg-white px-3 py-2";

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-3 p-6 pt-24">
      <h1 className="text-2xl font-semibold">{action}</h1>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
        placeholder="Email" aria-label="Email" className={field} />
      <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
        placeholder="Password" aria-label="Password" className={field} />
      <button className="w-full rounded-md bg-indigo-700 py-2 font-medium text-white">{action}</button>
      <button type="button" onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}
        className="text-sm text-indigo-700 hover:underline">
        {mode === "login" ? "Create an account" : "I already have an account"}
      </button>
    </form>
  );
}
