import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { api } from "../api";
import { Field, inputCls, type Role } from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";
import logoTree from "../assets/logo-tree.jpg";

const FIELDS = actionFields<typeof Actions>();

export function Login({
  onLogin,
}: {
  onLogin: (role: Role, name: string, mustChangePassword: boolean) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const login = useMutation({
    mutationFn: async () => api.verifyLogin({ email, password }),
    onSuccess: (data) => {
      if (data.ok && data.role) {
        onLogin(data.role as Role, data.name ?? data.role, data.mustChangePassword);
      } else {
        setError("Email or password is incorrect. Please check and try again.");
      }
    },
    onError: (e) => setError(e.message),
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--accent-deep)] px-4 py-10">
      <div className="rise-in w-full max-w-sm rounded-3xl bg-[var(--surface)] p-6 shadow-2xl">
        <div className="text-center">
          <img
            src={logoTree}
            alt="SpringHomestays gold tree emblem"
            className="mx-auto h-24 w-24 rounded-full object-cover"
          />
          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--accent)]">
            SpringHomestays
          </h1>
          <p className="text-sm tracking-wide text-[var(--gold)]">MANAGEMENT</p>
          <p className="mt-1 text-sm italic text-[var(--dim)]">Better Place to Call Home</p>
          <p className="text-xs text-[var(--dim)]">Chennai · Since 2016</p>
        </div>
        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!email.trim() || !password) {
              setError("Please enter your email and password.");
              return;
            }
            setError("");
            login.mutate();
          }}
        >
          <Field label="Email">
            <input
              {...FIELDS.verifyLogin.email}
              className={inputCls}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              placeholder="springhomestay@gmail.com"
            />
          </Field>
          <Field label="Password">
            <input
              {...FIELDS.verifyLogin.password}
              className={inputCls}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </Field>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button
            type="submit"
            disabled={login.isPending}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            <Lock size={15} />
            {login.isPending ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-[var(--dim)]">
          Private owner &amp; family access only. There is no public registration —
          new accounts are created by the owner inside the CRM.
        </p>
      </div>
    </div>
  );
}
