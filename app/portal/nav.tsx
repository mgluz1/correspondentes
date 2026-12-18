"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  ["/portal", "Início"],
  ["/portal/solicitar", "Solicitar"],
  ["/portal/sei", "Cadastro no SEI"],
  ["/portal/acompanhar", "Acompanhar"],
] as const;

export function Nav() {
  const path = usePathname().replace(/\/$/, "") || "/portal";
  return (
    <nav className="pnav" aria-label="Portal">
      {items.map(([href, label]) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
