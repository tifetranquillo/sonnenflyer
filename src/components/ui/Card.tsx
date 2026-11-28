export function Card({
  className = "",
  children,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      className={`rounded-[var(--radius-card)] ${className}`}
      style={{
        background: "var(--bg-elevated)",
        boxShadow: "0 1px 2px #00000014, 0 6px 20px #00000012",
        ...props.style,
      }}
      {...props}
    >
      {children}
    </div>
  );
}

export function Row({
  label,
  value,
  className = "",
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 py-2.5 ${className}`}
      style={{ borderBottom: "1px solid var(--separator)" }}
    >
      <span className="text-body" style={{ color: "var(--label-secondary)" }}>
        {label}
      </span>
      <span className="text-body tabular font-medium">{value}</span>
    </div>
  );
}
