import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, ShieldCheck, Users } from "lucide-react";
import { api } from "../api";
import { ConfirmButton, Field, inputCls, type Role } from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

export function Settings({
  role,
  onRoleChange,
  mustChangePassword,
  onPasswordChanged,
}: {
  role: Role;
  onRoleChange: (r: Role) => void;
  mustChangePassword: boolean;
  onPasswordChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const access = useQuery({
    queryKey: ["access"],
    queryFn: () => api.getAccessState({}),
  });
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMessage, setPwMessage] = useState("");
  const [family, setFamily] = useState({
    name: "",
    email: "",
    password: "",
    role: "Family Admin" as "Family Admin" | "Family Viewer",
    active: true,
  });
  const [familyMessage, setFamilyMessage] = useState("");

  const changePw = useMutation({
    mutationFn: async () =>
      api.changeOwnerPassword({ currentPassword: currentPw, newPassword: newPw }),
    onSuccess: () => {
      setPwMessage("Password changed. Use the new password next time you sign in.");
      setCurrentPw("");
      setNewPw("");
      onPasswordChanged();
      queryClient.invalidateQueries({ queryKey: ["access"] });
    },
    onError: (e) => setPwMessage(e.message),
  });
  const saveFamily = useMutation({
    mutationFn: async () =>
      api.saveFamilyAccount({
        name: family.name,
        email: family.email,
        ...(family.password ? { password: family.password } : {}),
        role: family.role,
        active: family.active,
      }),
    onSuccess: () => {
      setFamilyMessage("Family account saved.");
      setFamily({ name: "", email: "", password: "", role: "Family Admin", active: true });
      queryClient.invalidateQueries({ queryKey: ["access"] });
    },
    onError: (e) => setFamilyMessage(e.message),
  });
  const deleteFamily = useMutation({
    mutationFn: async (email: string) => api.deleteFamilyAccount({ email }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["access"] }),
  });

  const isOwner = role === "Owner";

  return (
    <div className="space-y-5">
      <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Access &amp; Settings</h2>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <h3 className="mb-1 flex items-center gap-2 font-display text-base font-semibold text-[var(--accent-deep)]">
          <ShieldCheck size={18} /> Your access role
        </h3>
        <p className="mb-3 max-w-2xl text-sm text-[var(--dim)]">
          This CRM is private to your Muse account — only people signed in to this account can open it.
          The role below controls what can be edited in this session: Owner and Family Admin can add and
          edit records; Family Viewer is read-only. Switch role when handing the phone to a family member.
        </p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Active role">
          {(["Owner", "Family Admin", "Family Viewer"] as Role[]).map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={role === r}
              className={`rounded-lg px-4 py-2 text-sm font-semibold ${role === r ? "bg-[var(--accent)] text-white" : "border border-[var(--border)] bg-white"}`}
              onClick={() => onRoleChange(r)}
            >
              {r}
            </button>
          ))}
        </div>
      </section>

      {mustChangePassword ? (
        <p className="rounded-xl border border-[var(--gold)] bg-[var(--gold-soft)] px-4 py-3 text-sm font-medium">
          You are still using the initial password from setup. Please change it below — it protects your
          family&apos;s business data.
        </p>
      ) : null}

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <h3 className="mb-3 flex items-center gap-2 font-display text-base font-semibold text-[var(--accent-deep)]">
          <KeyRound size={18} /> Owner account
        </h3>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Owner sign-in email</div>
            <div className="font-medium">{access.data?.ownerEmail ?? "…"}</div>
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">Initial password changed</div>
            <div className="font-medium">{access.data ? (access.data.mustChangePassword ? "Not yet" : "Yes") : "…"}</div>
          </div>
        </div>
        {isOwner ? (
          <form
            className="mt-4 grid gap-3 sm:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (newPw.length < 6) {
                setPwMessage("New password must be at least 6 characters.");
                return;
              }
              changePw.mutate();
            }}
          >
            <Field label="Current password">
              <input {...FIELDS.changeOwnerPassword.currentPassword} className={inputCls} type="password" value={currentPw} onChange={(e) => setCurrentPw(e.target.value)} autoComplete="current-password" />
            </Field>
            <Field label="New password">
              <input {...FIELDS.changeOwnerPassword.newPassword} className={inputCls} type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" />
            </Field>
            <div className="flex items-end">
              <button type="submit" disabled={changePw.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                Change password
              </button>
            </div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-[var(--dim)]">Only the Owner role can change the owner password.</p>
        )}
        {pwMessage ? <p className="mt-2 text-sm text-[var(--accent)]">{pwMessage}</p> : null}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <h3 className="mb-1 flex items-center gap-2 font-display text-base font-semibold text-[var(--accent-deep)]">
          <Users size={18} /> Family accounts
        </h3>
        <p className="mb-3 text-sm text-[var(--dim)]">
          Family members sign in with their own email and password on the login screen. There is no public
          registration — accounts exist only when the owner creates them here.
        </p>
        {access.data?.familyAccounts.length === 0 ? (
          <p className="mb-3 text-sm text-[var(--dim)]">No family accounts yet.</p>
        ) : (
          <ul className="mb-4 divide-y divide-[var(--border)]">
            {access.data?.familyAccounts.map((f) => (
              <li key={f.email} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <strong>{f.name}</strong> · {f.email} · {f.role} · {f.active ? "Active" : "Deactivated"}
                </span>
                {isOwner ? (
                  <span className="flex gap-3">
                    <button
                      type="button"
                      className="font-medium text-[var(--accent)] hover:underline"
                      onClick={() =>
                        setFamily({
                          name: f.name,
                          email: f.email,
                          password: "",
                          role: f.role as "Family Admin" | "Family Viewer",
                          active: f.active,
                        })
                      }
                    >
                      Edit
                    </button>
                    <ConfirmButton label="Remove" confirmLabel="Confirm remove" onConfirm={() => deleteFamily.mutate(f.email)} />
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {isOwner ? (
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!family.name.trim() || !family.email.trim()) {
                setFamilyMessage("Name and email are required.");
                return;
              }
              saveFamily.mutate();
            }}
          >
            <Field label="Family member name">
              <input {...FIELDS.saveFamilyAccount.name} className={inputCls} value={family.name} onChange={(e) => setFamily((f) => ({ ...f, name: e.target.value }))} />
            </Field>
            <Field label="Email (their sign-in)">
              <input {...FIELDS.saveFamilyAccount.email} className={inputCls} type="email" value={family.email} onChange={(e) => setFamily((f) => ({ ...f, email: e.target.value }))} />
            </Field>
            <Field label="Password (leave blank to keep existing)">
              <input {...FIELDS.saveFamilyAccount.password} className={inputCls} type="password" value={family.password} onChange={(e) => setFamily((f) => ({ ...f, password: e.target.value }))} autoComplete="new-password" />
            </Field>
            <Field label="Role">
              <select aria-label="Family account role" className={inputCls} value={family.role} onChange={(e) => setFamily((f) => ({ ...f, role: e.target.value as "Family Admin" | "Family Viewer" }))}>
                <option value="Family Admin">Family Admin — can manage records</option>
                <option value="Family Viewer">Family Viewer — read only</option>
              </select>
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="h-4 w-4 accent-[#065f46]" checked={family.active} onChange={(e) => setFamily((f) => ({ ...f, active: e.target.checked }))} />
              Account active
            </label>
            <div className="flex items-end justify-end">
              <button type="submit" disabled={saveFamily.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                Save family account
              </button>
            </div>
          </form>
        ) : null}
        {familyMessage ? <p className="mt-2 text-sm text-[var(--accent)]">{familyMessage}</p> : null}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
        <h3 className="mb-2 font-display text-base font-semibold text-[var(--accent-deep)]">Recent sign-ins</h3>
        {access.data?.loginHistory.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No sign-ins recorded yet.</p>
        ) : (
          <ul className="divide-y divide-[var(--border)] text-sm">
            {access.data?.loginHistory.map((h, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span>{h.email} · {h.role}</span>
                <span className={h.result === "Success" ? "text-[var(--accent)]" : "text-red-600"}>
                  {h.result} · {new Date(h.at).toLocaleString("en-IN")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
