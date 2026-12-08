import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { api, type ApiResponse } from "../api";
import {
ConfirmButton,
EmptyState,
Field,
Modal,
StatusPill,
inputCls,
type Role,
} from "../lib";
import { actionFields } from "@hatch/space-sdk/fields";
import type { Actions } from "../../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
type Room = ApiResponse<typeof api, "listRooms">["rooms"][number];

function BedDots({ room }: { room: Room }) {
  const dots: { color: string; label: string }[] = [];
  for (let i = 0; i < room.occupiedBeds; i++) dots.push({ color: "bg-emerald-600", label: "Occupied" });
  for (let i = 0; i < room.reservedBeds; i++) dots.push({ color: "bg-[var(--gold)]", label: "Reserved" });
  for (let i = 0; i < room.maintenanceBeds; i++) dots.push({ color: "bg-red-500", label: "Maintenance" });
  for (let i = 0; i < room.vacantBeds; i++) dots.push({ color: "bg-stone-300", label: "Vacant" });
  if (dots.length === 0) return <span className="text-xs text-[var(--dim)]">No beds recorded</span>;
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Bed status">
      {dots.map((d, i) => (
        <span key={i} title={d.label} className={`h-3.5 w-3.5 rounded-full ${d.color}`} />
      ))}
    </div>
  );
}

function RoomForm({
  initial,
  role,
  onClose,
}: {
  initial: Room | null;
  role: Role;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    roomNumber: initial?.roomNumber ?? "",
    block: initial?.block ?? "",
    floor: initial?.floor ?? "",
    sharingType: initial?.sharingType ?? "",
    acType: initial?.acType ?? "AC",
    totalBeds: initial?.totalBeds ?? 0,
    occupiedBeds: initial?.occupiedBeds ?? 0,
    reservedBeds: initial?.reservedBeds ?? 0,
    maintenanceBeds: initial?.maintenanceBeds ?? 0,
    status: initial?.status ?? "Available",
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      api.saveRoom({
        ...(initial ? { id: initial.id } : {}),
        roomNumber: form.roomNumber,
        block: form.block,
        floor: form.floor || undefined,
        sharingType: form.sharingType || undefined,
        acType: form.acType || undefined,
        totalBeds: form.totalBeds,
        occupiedBeds: form.occupiedBeds,
        reservedBeds: form.reservedBeds,
        maintenanceBeds: form.maintenanceBeds,
        status: form.status,
        actorRole: role,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries();
      onClose();
    },
    onError: (e) => setError(e.message),
  });
  const num = (k: "totalBeds" | "occupiedBeds" | "reservedBeds" | "maintenanceBeds") => (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => setForm((f) => ({ ...f, [k]: Number(e.target.value) || 0 }));
  const txt = (k: "roomNumber" | "block" | "floor") => (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!form.roomNumber.trim() || !form.block.trim()) {
          setError("Room number and block are required.");
          return;
        }
        if (form.occupiedBeds + form.reservedBeds + form.maintenanceBeds > form.totalBeds) {
          setError("Occupied + reserved + maintenance beds cannot exceed total beds.");
          return;
        }
        save.mutate();
      }}
      className="space-y-3"
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Room number *">
          <input {...FIELDS.saveRoom.roomNumber} className={inputCls} value={form.roomNumber} onChange={txt("roomNumber")} placeholder="1A · Room 1" />
        </Field>
        <Field label="Block *">
          <input {...FIELDS.saveRoom.block} className={inputCls} value={form.block} onChange={txt("block")} placeholder="1A" />
        </Field>
        <Field label="Floor">
          <input {...FIELDS.saveRoom.floor} className={inputCls} value={form.floor} onChange={txt("floor")} />
        </Field>
        <Field label="Sharing type">
          <select aria-label="Sharing type" className={inputCls} value={form.sharingType} onChange={(e) => setForm((f) => ({ ...f, sharingType: e.target.value }))}>
            <option value="">—</option>
            {["2 Sharing", "3 Sharing", "4 Sharing", "5 Sharing"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="AC / Non-AC">
          <select aria-label="AC type" className={inputCls} value={form.acType} onChange={(e) => setForm((f) => ({ ...f, acType: e.target.value }))}>
            <option value="AC">AC</option>
            <option value="Non-AC">Non-AC</option>
          </select>
        </Field>
        <Field label="Room status">
          <select aria-label="Room status" className={inputCls} value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}>
            {["Available", "Full", "Maintenance"].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Total beds">
          <input {...FIELDS.saveRoom.totalBeds} className={inputCls} type="number" value={form.totalBeds} onChange={num("totalBeds")} />
        </Field>
        <Field label="Occupied beds">
          <input {...FIELDS.saveRoom.occupiedBeds} className={inputCls} type="number" value={form.occupiedBeds} onChange={num("occupiedBeds")} />
        </Field>
        <Field label="Reserved beds">
          <input {...FIELDS.saveRoom.reservedBeds} className={inputCls} type="number" value={form.reservedBeds} onChange={num("reservedBeds")} />
        </Field>
        <Field label="Maintenance beds">
          <input {...FIELDS.saveRoom.maintenanceBeds} className={inputCls} type="number" value={form.maintenanceBeds} onChange={num("maintenanceBeds")} />
        </Field>
      </div>
      <p className="text-xs text-[var(--dim)]">Vacant beds are calculated automatically: total − occupied − reserved − maintenance.</p>
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--dim)]" onClick={onClose}>Cancel</button>
        <button type="submit" disabled={save.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {save.isPending ? "Saving…" : "Save room"}
        </button>
      </div>
    </form>
  );
}

export function Rooms({ role }: { role: Role }) {
  const canEdit = role !== "Family Viewer";
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Room | null>(null);
  const [showForm, setShowForm] = useState(false);
  const rooms = useQuery({ queryKey: ["rooms"], queryFn: () => api.listRooms({}) });
  const del = useMutation({
    mutationFn: async (id: number) => api.deleteRoom({ id, actorRole: role }),
    onSuccess: () => queryClient.invalidateQueries(),
    onError: (e) => setDelError(e.message),
  });
  const [delError, setDelError] = useState("");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-2xl font-bold text-[var(--accent-deep)]">Rooms &amp; Vacancy</h2>
        {canEdit ? (
          <button type="button" className="flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white" onClick={() => { setEditing(null); setShowForm(true); }}>
            <Plus size={16} /> Add room
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-4 text-xs font-medium text-[var(--dim)]">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-emerald-600" /> Occupied</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-[var(--gold)]" /> Reserved</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-stone-300" /> Vacant</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-full bg-red-500" /> Maintenance</span>
      </div>
      {delError ? <p className="text-sm text-red-600">{delError}</p> : null}
      {rooms.isPending ? (
        <p className="py-8 text-center text-sm text-[var(--dim)]">Loading rooms…</p>
      ) : rooms.data?.rooms.length === 0 ? (
        <EmptyState message="No rooms yet. Import the workbook or add rooms manually." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rooms.data?.rooms.map((room) => (
            <article key={room.id} className="rise-in rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-bold text-[var(--accent-deep)]">{room.roomNumber}</h3>
                  <p className="text-xs text-[var(--dim)]">
                    {room.sharingType ?? ""} {room.acType ? `· ${room.acType}` : ""} {room.floor ? `· Floor ${room.floor}` : ""}
                  </p>
                </div>
                <StatusPill status={room.status} />
              </div>
              <div className="mt-3"><BedDots room={room} /></div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                <div><div className="text-base font-bold">{room.totalBeds}</div>Total</div>
                <div><div className="text-base font-bold text-emerald-700">{room.occupiedBeds}</div>Occupied</div>
                <div><div className="text-base font-bold text-stone-500">{room.vacantBeds}</div>Vacant</div>
                <div><div className="text-base font-bold text-[var(--gold)]">{room.reservedBeds}</div>Reserved</div>
              </div>
              {room.occupants.length > 0 ? (
                <p className="mt-3 border-t border-[var(--border)] pt-2 text-xs text-[var(--dim)]">
                  {room.occupants.join(" · ")}
                </p>
              ) : null}
              {canEdit ? (
                <div className="mt-3 flex items-center gap-4 border-t border-[var(--border)] pt-3">
                  <button type="button" className="flex items-center gap-1 text-sm font-medium text-[var(--accent)]" onClick={() => { setEditing(room); setShowForm(true); }}>
                    <Pencil size={14} /> Edit beds
                  </button>
                  <ConfirmButton label="Delete room" confirmLabel="Confirm delete" onConfirm={() => del.mutate(room.id)} />
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}
      {showForm ? (
        <Modal title={editing ? "Edit room" : "Add room"} onClose={() => setShowForm(false)}>
          <RoomForm initial={editing} role={role} onClose={() => setShowForm(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
