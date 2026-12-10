"use client";
import { useId } from "react";
import { ADDRESS_TYPES, addressTypeLabel, addressTypeNotices, type AddressType } from "@/lib/address-type";
import type { Lang } from "@/lib/pricing";

/** Menu "tipologia di sede" (registered office / local unit / secondary office) with the notices that go with the choice.
 * `hourPrice` is the formatted catalogue price of one office hour (empty if the catalogue has none). */
export function AddressTypeField({ lang, value, onChange, hourPrice }: { lang: Lang; value: AddressType; onChange: (value: AddressType) => void; hourPrice: string }) {
  const id = useId(); const it = lang === "it"; const notices = addressTypeNotices(value, lang, hourPrice);
  return <div className="address-type-field">
    <label htmlFor={id}>{it ? "Tipologia di sede" : "Type of address"}
      <select id={id} value={value} onChange={e => onChange(e.target.value as AddressType)}>
        {ADDRESS_TYPES.map(type => <option key={type} value={type}>{addressTypeLabel(type, lang)}</option>)}
      </select>
    </label>
    {notices.length > 0 && <div className="address-type-notes" role="note">{notices.map(notice => <p key={notice}>{notice}</p>)}</div>}
  </div>;
}
