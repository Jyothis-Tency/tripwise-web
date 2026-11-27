import { useState } from "react";
import { X, Building2 } from "lucide-react";
import { createAgency } from "../../bulk-entry/api";
import { createDriver } from "../api";
import { linkParty } from "../../transactions/api";

interface AddPartyModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-200 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-indigo-400 dark:focus:ring-indigo-500/30";
const labelCls = "mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400";

export function AddPartyModal({ onClose, onSuccess }: AddPartyModalProps) {
  // "Also a driver" creates the agency + driver under one shared account.
  const [both, setBoth] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [place, setPlace] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError(both ? "Name is required." : "Agency name is required.");
      return;
    }
    if (phone.length !== 10) {
      setError("Phone number must be exactly 10 digits.");
      return;
    }
    if (both && !email.trim()) {
      setError("Email is required for the driver login.");
      return;
    }

    setSaving(true);
    setError("");
    let agencyId = "";
    try {
      const agency = await createAgency(trimmed, phone);
      agencyId = String(agency._id ?? agency.id ?? "");

      if (both) {
        const parts = trimmed.split(/\s+/);
        const driver = await createDriver({
          firstName: (parts[0] || "").toUpperCase(),
          lastName: parts.slice(1).join(" ").toUpperCase(),
          email: email.trim().toLowerCase(),
          phone,
          place: place.trim() || undefined,
          password: "password123",
        });
        const driverId = String(
          (driver as { _id?: string; id?: string })._id ??
            (driver as { id?: string }).id ??
            "",
        );
        await linkParty({ agencyId, driverId, displayName: trimmed });
      }
      onSuccess();
    } catch (err: unknown) {
      const raw = String(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "",
      );
      let msg = raw || (both ? "Failed to add driver + agency." : "Failed to add agency.");
      if (/E11000|duplicate key/i.test(raw)) {
        msg = /phone/i.test(raw)
          ? "Someone with this phone number already exists."
          : "Someone with this email already exists.";
      }
      if (both && agencyId) {
        msg += " (The agency was created — you can find it under the Agency tab.)";
      }
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm dark:bg-black/60">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1e2638] dark:bg-[#0e121d]">
        <div className="flex items-center gap-2 bg-indigo-600 px-5 py-4 dark:bg-indigo-500">
          <Building2 className="h-5 w-5 text-white" />
          <h3 className="flex-1 font-semibold text-white">
            {both ? "Add Driver + Agency" : "Add New Agency"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-white/70 transition hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
            <input
              type="checkbox"
              checked={both}
              onChange={(e) => setBoth(e.target.checked)}
              className="h-3.5 w-3.5 accent-indigo-600"
            />
            This person is also a driver
          </label>

          <div>
            <label className={labelCls}>{both ? "Name *" : "Agency name *"}</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={both ? "John Doe" : "Sunrise Travels"}
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Phone Number *</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="9876543210"
              maxLength={10}
              className={inputCls}
            />
          </div>

          {both && (
            <>
              <div>
                <label className={labelCls}>Email *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value.toLowerCase())}
                  placeholder="john@gmail.com"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Place</label>
                <input
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="Ernakulam"
                  className={inputCls}
                />
              </div>
            </>
          )}

          {error && <p className="text-xs text-red-500 dark:text-red-400">{error}</p>}
        </div>

        <div className="flex gap-2 px-5 pb-5">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving}
            className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {saving ? "Adding…" : both ? "Add Driver + Agency" : "Add Agency"}
          </button>
        </div>
      </div>
    </div>
  );
}
