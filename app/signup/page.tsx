"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function SignupPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const resp = await fetch("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
    if (!resp.ok) {
      const data = await resp.json().catch(()=>({error:"Signup failed"}));
      setError(data.error || "Signup failed");
      setLoading(false);
      return;
    }
    router.push("/login");
  }
  return (
    <div className="min-h-dvh grid place-items-center p-6">
      <form onSubmit={onSubmit} className="w-full max-w-sm border rounded-lg p-6 space-y-4 bg-background">
        <div className="text-xl font-semibold text-center">Create an account</div>
        <label className="grid gap-1 text-sm">
          <span>Username</span>
          <input className="border rounded-md px-3 py-2 bg-transparent" value={username} onChange={(e)=>setUsername(e.target.value)} required />
        </label>
        <label className="grid gap-1 text-sm">
          <span>Password</span>
          <input type="password" className="border rounded-md px-3 py-2 bg-transparent" value={password} onChange={(e)=>setPassword(e.target.value)} required />
        </label>
        {error && <div className="text-sm text-red-500">{error}</div>}
        <button disabled={loading} className="w-full h-10 rounded-md border font-medium hover:bg-black/5 dark:hover:bg-white/10">{loading?"Creating...":"Sign up"}</button>
        <div className="text-sm text-center">Already have an account? <a href="/login" className="underline">Sign in</a></div>
      </form>
    </div>
  );
}


