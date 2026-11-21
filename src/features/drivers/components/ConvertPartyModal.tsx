import { useState } from "react";
import { X, Repeat } from "lucide-react";
import { createAgency } from "../../bulk-entry/api";
import { createDriver } from "../api";
import { fetchParties, linkParty } from "../../transactions/api";

type Props =
  | {
      kind: "driver-to-agency";
      /** Driver being converted */
      name: string;
      phone: string;
      driverId: string;
      onClose: () => void;
      onSuccess: () => void;
    }
  | {
      kind: "agency-to-driver";
      /** Agency being converted */
      name: string;
      phone: string;
      agencyId: string;
      onClose: () => void;
      onSuccess: () => void;
    };

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-400 focus:ring-1 focus:ring-indigo-200 dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:placeholder:text-slate-500";
const labelCls = "mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400";

const tenDigits = (v: string) => v.replace(/\D/g, "").slice(-10);

export function ConvertPartyModal(props: Props) {
  const { kind, name: initialName, onClose, onSuccess } = props;
  const toAgency = kind === "driver-to-agency";
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState("");
  const [place, setPlace] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const phone = tenDigits(props.phone);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return setError("Name is required.");
    if (phone.length !== 10) {
      return setError("A valid 10-digit phone number is needed to convert.");
    }
    if (!toAgency && !email.trim()) {
      return setError("Email is required for the driver login.");
    }

    setSaving(true);
    setError("");
    try {
      if (props.kind === "driver-to-agency") {
        // Reuse an unlinked agency with the same phone if one exists.
        let agencyId = "";
        const existing = await fetchParties({ role: "agency", search: phone }).catch(() => []);
        const match = existing.find(
          (p) =>
            p.agencyId &&
            !p.driverId &&
            p.phoneNormalized.endsWith(phone),
        );
        if (match?.agencyId) {
          agencyId = match.agencyId;
        } else {
          const agency = await createAgency(trimmed, phone);
          agencyId = String(agency._id ?? agency.id ?? "");
        }
        await linkParty({ agencyId, driverId: props.driverId, displayName: trimmed });
      } else {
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
        await linkParty({ agencyId: props.agencyId, driverId, displayName: trimmed });
      }
      onSuccess();
    } catch (err: unknown) {
      const raw = String(
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "",
      );
      setError(
        /E11000|duplicate key|already exists/i.test(raw)
          ? `${raw || "Duplicate record"} — a ${toAgency ? "agency" : "driver"} with these details already exists.`
          : raw || "Conversion failed. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm dark:bg-black/60">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1e2638] dark:bg-[#0e121d]">
        <div className="flex items-center gap-2 bg-indigo-600 px-5 py-4 dark:bg-indigo-500">
          <Repeat className="h-5 w-5 text-white" />
          <h3 className="flex-1 font-semibold text-white">Convert to Agency + Driver</h3>
          <button type="button" onClick={onClose} className="text-white/70 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 px-5 py-4">
          <p className="rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-800 dark:bg-indigo-500/10 dark:text-indigo-200">
            {toAgency
              ? "An agency account will be created for this driver and both will share one combined account and ledger."
              : "A driver profile with login will be created for this agency and both will share one combined account and ledger."}
          </p>

          <div>
            <label className={labelCls}>{toAgency ? "Agency name *" : "Driver name *"}</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </div>

          <div>
            <label className={labelCls}>Phone</label>
            <input value={phone} disabled className={`${inputCls} opacity-60`} />
          </div>

          {!toAgency && (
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
            className="flex-1 rounded-xl border border-slate-200 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className="flex-1 rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {saving ? "Converting…" : "Convert"}
          </button>
        </div>
      </div>
    </div>
  );
}
