import { SiteHeader, SiteFooter } from "./ui";
import Link from "next/link";
export function Lab({
  active,
  title,
  description,
  children,
}: {
  active: "radar" | "replay" | "performance";
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <SiteHeader active={active} />
      <main className="workspace lab">
        <div className="lab-heading">
          <h1>
            {title}
            <span>.</span>
          </h1>
          <p>{description}</p>
        </div>
        <div className="segments">
          {(["radar", "replay", "performance"] as const).map((k) => (
            <Link
              key={k}
              aria-current={active === k ? "page" : undefined}
              href={"/" + k}
            >
              {k}
            </Link>
          ))}
        </div>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
export function Stats({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="lab-stats">
      {items.map(([label, value]) => (
        <div key={label}>
          <small>{label}</small>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}
