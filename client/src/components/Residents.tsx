import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Search } from "lucide-react";
import { api, type ApiResponse } from "../api";
import {
ConfirmButton,
EmptyState,
Field,
Modal,
StatusPill,
fmtDate,
inr,
inputCls,
monthLabel,
type Role,
} from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

type Resident = ApiResponse<typeof api, "listResidents">["residents"][number];

const emptyForm = {
  fullName: "",
  phone: "",
  altPhone: "",
  parentContact: "",
  emergencyContact: "",
  email: "",
  joiningDate: "",
  roomId: "",
  bedNumber: "",
  sharingType: "",
  acType: "AC",
  monthlyRent: 0,
  maintenance: 0,
  securityDeposit: 0,
  paymentStatus: "Pending",
  occupancyStatus: "Active",
  documentsNote: "",
  remarks: "",
};

function ResidentForm({
  initial,
  rooms,
  role,
  onClose,
}: {
  initial: Resident | null;
  rooms: { id: number; roomNumber: string }[];
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState(
    initial
      ? {
          fullName: initial.fullName,
          phone: initial.phone ?? "",
          altPhone: initial.altPhone ?? "",
          parentContact: initial.parentContact ?? "",
          emergencyContact: initial.emergencyContact ?? "",
          email: initial.email ?? "",
          joiningDate: initial.joiningDate ?? "",
          roomId: initial.roomId ? String(initial.roomId) : "",
          bedNumber: initial.bedNumber ?? "",
          sharingType: initial.sharingType ?? "",
          acType: initial.acType ?? "AC",
          monthlyRent: initial.monthlyRent,
          maintenance: initial.maintenance,
          securityDeposit: initial.securityDeposit,
          paymentStatus: initial.paymentStatus,
          occupancyStatus: initial.occupancyStatus,
          documentsNote: initial.documentsNote ?? "",
          remarks: initial.remarks ?? "",
        }
      : emptyForm,
  );
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      api.saveResident({
        ...(initial ? { id: initial.id } : {}),
        fullName: form.fullName,
        phone: form.phone || undefined,
        altPhone: form.altPhone || undefined,
        parentContact: form.parentContact || undefined,
        emergencyContact: form.emergencyContact || undefined,
        email: form.email || undefined,
        joiningDate: (form.joiningDate || undefined) as never,
        roomId: form.roomId ? Number(form.roomId) : undefined,
        bedNumber: form.bedNumber || undefined,
        sharingType: form.sharingType || undefined,
        acType: form.acType || undefined,
        monthlyRent: form.monthlyRent,
        maintenance: form.maintenance,
        securityDeposit: form.securityDeposit,
        paymentStatus: form.paymentStatus,
        occupancyStatus: form.occupancyStatus,
        documentsNote: form.documentsNote || undefined,
        remarks: form.remarks || undefined,
        actorRole: role,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(e.message),
  });
  const set = (k: keyof typeof form) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) =>
    setForm((f) => ({
      ...f,
      [k]:
        k === "monthlyRent" || k === "maintenance" || k === "securityDeposit"
          ? Number(e.target.value) || 0
          : e.target.value,
    }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.fullName.trim()) {
          setError("Please enter the resident's full name.");
          return;
        }
        save.mutate();
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Full name *">
          <input {...FIELDS.saveResident.fullName} className={inputCls} value={form.fullName} onChange={set("fullName")} required />
        </Field>
        <Field label="Phone number">
          <input {...FIELDS.saveResident.phone} className={inputCls} value={form.phone} onChange={set("phone")} inputMode="tel" />
        </Field>
        <Field label="Alternative phone">
          <input {...FIELDS.saveResident.altPhone} className={inputCls} value={form.altPhone} onChange={set("altPhone")} inputMode="tel" />
        </Field>
        <Field label="Parent contact">
          <input {...FIELDS.saveResident.parentContact} className={inputCls} value={form.parentContact} onChange={set("parentContact")} />
        </Field>
        <Field label="Emergency contact">
          <input {...FIELDS.saveResident.emergencyContact} className={inputCls} value={form.emergencyContact} onChange={set("emergencyContact")} />
        </Field>
        <Field label="Email">
          <input {...FIELDS.saveResident.email} className={inputCls} value={form.email} onChange={set("email")} type="email" />
        </Field>
        <Field label="Joining date">
          <input {...FIELDS.saveResident.joiningDate} className={inputCls} value={form.joiningDate} onChange={set("joiningDate")} type="date" />
        </Field>
        <Field label="Room">
          <select aria-label="Room" className={inputCls} value={form.roomId} onChange={set("roomId")}>
            <option value="">No room assigned</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>{r.roomNumber}</option>
            ))}
          </select>
        </Field>
        <Field label="Bed number">
          <input {...FIELDS.saveResident.bedNumber} className={inputCls} value={form.bedNumber} onChange={set("bedNumber")} />
        </Field>
        <Field label="Sharing type">
          <select aria-label="Sharing type" className={inputCls} value={form.sharingType} onChange={set("sharingType")}>
            <option value="">—</option>
            {["2 Sharing", "3 Sharing", "4 Sharing", "5 Sharing"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="AC / Non-AC">
          <select aria-label="AC type" className={inputCls} value={form.acType} onChange={set("acType")}>
            <option value="AC">AC</option>
            <option value="Non-AC">Non-AC</option>
          </select>
        </Field>
        <Field label="Monthly rent (₹)">
          <input {...FIELDS.saveResident.monthlyRent} className={inputCls} value={form.monthlyRent} onChange={set("monthlyRent")} type="number" />
        </Field>
        <Field label="Maintenance (₹)">
          <input {...FIELDS.saveResident.maintenance} className={inputCls} value={form.maintenance} onChange={set("maintenance")} type="number" />
        </Field>
        <Field label="Security deposit (₹)">
          <input {...FIELDS.saveResident.securityDeposit} className={inputCls} value={form.securityDeposit} onChange={set("securityDeposit")} type="number" />
        </Field>
        <Field label="Payment status">
          <select aria-label="Payment status" className={inputCls} value={form.paymentStatus} onChange={set("paymentStatus")}>
            {["Paid", "Partially Paid", "Pending", "Overdue"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Occupancy status">
          <select aria-label="Occupancy status" className={inputCls} value={form.occupancyStatus} onChange={set("occupancyStatus")}>
            {["Active", "Notice Given", "Vacated"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Documents note">
        <input {...FIELDS.saveResident.documentsNote} className={inputCls} value={form.documentsNote} onChange={set("documentsNote")} />
      </Field>
      <Field label="Remarks">
        <textarea {...FIELDS.saveResident.remarks} className={inputCls} rows={2} value={form.remarks} onChange={set("remarks")} />
      </Field>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save resident"}
        </button>
      </div>
    </form>
  );
}

function ResidentProfile({
  id,
  role,
  canEdit,
  onClose,
}: {
  id: number;
  role: Role;
  canEdit: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ["resident", id],
    queryFn: () => api.getResident({ id }),
  });
  const [note, setNote] = useState("");
  const addRemark = useMutation({
    mutationFn: async () =>
      api.addRemark({ entityType: "resident", entityId: id, note, actorRole: role }),
    onSuccess: () => {
      setNote("");
      queryClient.invalidateQueries({ queryKey: ["resident", id] });
    },
    onError: (e) => alertNote(e.message),
  });
  const [noteError, setNoteError] = useState("");
  function alertNote(m: string) {
    setNoteError(m);
  }
  if (detail.isPending) return <p className="py-6 text-center text-sm text-[var(--dim)]">Loading profile…</p>;
  const data = detail.data;
  if (!data?.resident) return <p className="py-6 text-center text-sm">Resident not found.</p>;
  const r = data.resident;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-display text-xl font-bold text-[var(--accent-deep)]">{r.fullName}</div>
          <div className="text-sm text-[var(--dim)]">
            {r.residentCode} · {r.roomLabel ?? "No room"} {r.bedNumber ? `· Bed ${r.bedNumber}` : ""}
          </div>
        </div>
        <div className="flex gap-2">
          <StatusPill status={r.occupancyStatus} />
          <StatusPill status={r.paymentStatus} />
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
        {[
          ["Phone", r.phone ?? "—"],
          ["Alt phone", r.altPhone ?? "—"],
          ["Email", r.email ?? "—"],
          ["Parent contact", r.parentContact ?? "—"],
          ["Emergency contact", r.emergencyContact ?? "—"],
          ["Joined", fmtDate(r.joiningDate)],
          ["Sharing", r.sharingType ?? "—"],
          ["AC type", r.acType ?? "—"],
          ["Monthly rent", inr(r.monthlyRent)],
          ["Maintenance", inr(r.maintenance)],
          ["Security deposit", inr(r.securityDeposit)],
          ["Documents", r.documentsNote ?? "—"],
        ].map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--dim)]">{k}</dt>
            <dd className="font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {r.remarks ? (
        <div className="rounded-lg bg-[var(--surface-alt)] px-3 py-2 text-sm">
          <span className="font-semibold">Remarks: </span>
          {r.remarks}
        </div>
      ) : null}

      <div>
        <h4 className="mb-2 font-display text-base font-semibold text-[var(--accent-deep)]">Payment history</h4>
        {data.rentHistory.length === 0 ? (
          <p className="text-sm text-[var(--dim)]">No rent records yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border)] text-xs uppercase text-[var(--dim)]">
                  <th className="py-1.5 pr-2">Month</th>
                  <th className="py-1.5 pr-2">Rent</th>
                  <th className="py-1.5 pr-2">EB</th>
                  <th className="py-1.5 pr-2">Total</th>
                  <th className="py-1.5 pr-2">Paid</th>
                  <th className="py-1.5">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.rentHistory.map((h) => (
                  <tr key={h.id} className="border-b border-[var(--border)]/60">
                    <td className="py-1.5 pr-2">{monthLabel(h.month)}</td>
                    <td className="py-1.5 pr-2">{inr(h.rentAmount)}</td>
                    <td className="py-1.5 pr-2">{inr(h.ebAmount)}</td>
                    <td className="py-1.5 pr-2">{inr(h.totalDue)}</td>
                    <td className="py-1.5 pr-2">{inr(h.amountPaid)}</td>
                    <td className="py-1.5"><StatusPill status={h.paymentStatus} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h4 className="mb-2 font-display text-base font-semibold text-[var(--accent-deep)]">Remarks &amp; notes</h4>
        <ul className="space-y-2">
          {data.remarks.map((n) => (
            <li key={n.id} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm">
              <div>{n.note}</div>
              <div className="mt-0.5 text-xs text-[var(--dim)]">
                {n.authorRole} · {new Date(n.createdAt).toLocaleString("en-IN")}
              </div>
            </li>
          ))}
          {data.remarks.length === 0 ? (
            <li className="text-sm text-[var(--dim)]">No notes yet — add payment delays, maintenance issues, vacating discussions or special instructions here.</li>
          ) : null}
        </ul>
        {canEdit ? (
          <div className="mt-3 flex gap-2">
            <input
              {...FIELDS.addRemark.note}
              aria-label="Add a remark"
              className={inputCls}
              placeholder="Add a note (payment delay, maintenance issue, vacating notice…)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button
              type="button"
              className="shrink-0 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              disabled={!note.trim() || addRemark.isPending}
              onClick={() => addRemark.mutate()}
            >
              Add
            </button>
          </div>
        ) : null}
        {noteError ? <p className="mt-1 text-sm text-red-600">{noteError}</p> : null}
      </div>
      <div className="flex justify-end">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

export function Residents({ role }: { role: Role }) {
  const canEdit = role !== "Family Viewer";
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [occupancy, setOccupancy] = useState("");
  const [payment, setPayment] = useState("");
  const [editing, setEditing] = useState<Resident | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [profileId, setProfileId] = useState<number | null>(null);

  const residents = useQuery({
    queryKey: ["residents", search, occupancy, payment],
    queryFn: () =>
      api.listResidents({
        ...(search ? { search } : {}),
        ...(occupancy ? { occupancyStatus: occupancy } : {}),
        ...(payment ? { paymentStatus: payment } : {}),
      }),
  });
  const rooms = useQuery({
    queryKey: ["rooms"],
    queryFn: () => api.listRooms({}),
  });
  const del = useMutation({
    mutationFn: async (id: number) => api.deleteResident({ id, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Residents</h2>
        {canEdit ? (
          <button
            type="button"
            className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
            onClick={() => { setEditing(null); setShowForm(true); }}
          >
            <Plus size={16} /> Add resident
          </button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-52 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input
            aria-label="Search residents"
            className={`${inputCls} pl-9`}
            placeholder="Search by name, phone or resident ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select aria-label="Filter by occupancy" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={occupancy} onChange={(e) => setOccupancy(e.target.value)}>
          <option value="">All occupancy</option>
          {["Active", "Notice Given", "Vacated"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select aria-label="Filter by payment status" className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm" value={payment} onChange={(e) => setPayment(e.target.value)}>
          <option value="">All payments</option>
          {["Paid", "Partially Paid", "Pending", "Overdue"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {residents.isPending ? (
        <p className="py-8 text-center text-sm text-[var(--dim)]">Loading residents…</p>
      ) : residents.data?.residents.length === 0 ? (
        <EmptyState message="No residents found. Import the workbook from Reports & Settings, or add a resident." />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-alt)]/60 text-xs uppercase tracking-wide text-[var(--dim)]">
                <th className="px-4 py-3">Resident</th>
                <th className="px-4 py-3">Room</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3">Rent</th>
                <th className="px-4 py-3">Payment</th>
                <th className="px-4 py-3">Status</th>
                {canEdit ? <th className="px-4 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {residents.data?.residents.map((r) => (
                <tr key={r.id} className="border-b border-[var(--border)]/60 hover:bg-[var(--surface-alt)]/40">
                  <td className="px-4 py-3">
                    <button type="button" className="font-semibold text-[var(--accent)] hover:underline" onClick={() => setProfileId(r.id)}>
                      {r.fullName}
                    </button>
                    <div className="text-xs text-[var(--dim)]">{r.residentCode} · {r.phone ?? "No phone"}</div>
                  </td>
                  <td className="px-4 py-3">{r.roomLabel ?? "—"}{r.bedNumber ? ` · Bed ${r.bedNumber}` : ""}</td>
                  <td className="px-4 py-3">{fmtDate(r.joiningDate)}</td>
                  <td className="px-4 py-3">{inr(r.monthlyRent)}</td>
                  <td className="px-4 py-3"><StatusPill status={r.paymentStatus} /></td>
                  <td className="px-4 py-3"><StatusPill status={r.occupancyStatus} /></td>
                  {canEdit ? (
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-3">
                        <button type="button" aria-label={`Edit ${r.fullName}`} className="text-[var(--accent)]" onClick={() => { setEditing(r); setShowForm(true); }}>
                          <Pencil size={16} />
                        </button>
                        <ConfirmButton
                          label="Delete"
                          confirmLabel="Confirm delete"
                          onConfirm={() => del.mutate(r.id)}
                        />
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-[var(--dim)]">
        Tip: deleting removes a resident and their rent records. For residents who have left, set occupancy to Vacated instead so their history is preserved.
      </p>

      {showForm ? (
        <Modal title={editing ? "Edit resident" : "Add resident"} onClose={() => setShowForm(false)} wide>
          <ResidentForm
            initial={editing}
            rooms={rooms.data?.rooms ?? []}
            role={role}
            onClose={() => setShowForm(false)}
          />
        </Modal>
      ) : null}
      {profileId != null ? (
        <Modal title="Resident profile" onClose={() => setProfileId(null)} wide>
          <ResidentProfile id={profileId} role={role} canEdit={canEdit} onClose={() => setProfileId(null)} />
        </Modal>
      ) : null}
    </div>
  );
}
