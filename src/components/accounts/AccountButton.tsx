"use client";

import AuthButton from "./AuthButton";

export default function AccountButton({
  compact = false,
  fallbackIdentity = "",
}: {
  compact?: boolean;
  fallbackIdentity?: string;
}) {
  if (compact) return null;

  return (
    <div className="p-0">
      <div className="rounded-lg bg-slate-100 px-2 py-1">
        <AuthButton fallbackIdentity={fallbackIdentity} />
      </div>
    </div>
  );
}
