import { SiteHeader, SiteFooter } from "./ui";
import { ToolIntro } from "./tools";
export function Lab({
  active,
  title,
  description,
  actions,
  children,
}: {
  active: "radar" | "replay" | "performance";
  title: React.ReactNode;
  description: string;
  actions: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <SiteHeader active={active} />
      <main className="workspace lab">
        <ToolIntro tool={active} title={title} description={description}>
          <div className="lab-actions">{actions}</div>
        </ToolIntro>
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
