"use client";
import type { ReactNode } from "react";

/** Barra secundária: seções da área à esquerda, ações à direita. */
export default function SubNav<T extends string>({
  label,
  items,
  value,
  onSelect,
  children,
}: {
  label: string;
  items: { id: T; label: string; count?: number }[];
  value: T;
  onSelect: (id: T) => void;
  children?: ReactNode;
}) {
  return (
    <div className="subnav">
      <div className="wrap">
        <div className="tabs" role="tablist" aria-label={label}>
          {items.map((i) => (
            <button key={i.id} role="tab" aria-selected={value === i.id} onClick={() => onSelect(i.id)}>
              {i.label}
              {i.count !== undefined && <span className="count">{i.count}</span>}
            </button>
          ))}
        </div>
        {children && <div className="actions">{children}</div>}
      </div>
    </div>
  );
}
