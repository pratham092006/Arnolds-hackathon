"use client";

import { Plus, Trash2 } from "lucide-react";
import type { Entity, EntityType } from "@/citizen/lib/types";
import type { TKey } from "@/citizen/lib/i18n";
import { useApp } from "./Providers";

/** i18n key for an identifier type, e.g. t(entityKey("upi")). */
export const entityKey = (type: EntityType): TKey => `ent_${type}` as TKey;

const EDITABLE_TYPES: EntityType[] = ["upi", "phone", "url", "account", "email"];

/** Editable list of suspect identifiers; every AI-extracted field stays editable. */
export function EntityEditor({ value, onChange }: { value: Entity[]; onChange: (v: Entity[]) => void }) {
  const { t } = useApp();
  function update(i: number, patch: Partial<Entity>) {
    onChange(value.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  }
  return (
    <div className="space-y-2">
      {value.length === 0 && <p className="text-sm text-slate-600">{t("no_suspects")}</p>}
      {value.map((e, i) => (
        <div key={i} className="flex gap-2">
          <select
            aria-label={t("identifier_type")}
            value={e.type}
            onChange={(ev) => update(i, { type: ev.target.value as EntityType })}
            className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm w-36 shrink-0"
          >
            {EDITABLE_TYPES.map((ty) => (
              <option key={ty} value={ty}>
                {t(entityKey(ty))}
              </option>
            ))}
          </select>
          <input
            aria-label={t(entityKey(e.type))}
            value={e.value}
            onChange={(ev) => update(i, { value: ev.target.value })}
            className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
          />
          <button
            type="button"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
            aria-label={`${t("remove")} ${e.value}`}
            className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-600"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...value, { type: "phone", value: "" }])}
        className="inline-flex items-center gap-1 text-sm font-medium text-navy-700 hover:underline"
      >
        <Plus size={16} /> {t("add_identifier")}
      </button>
    </div>
  );
}
