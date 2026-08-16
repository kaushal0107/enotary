export function rupees(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(paise / 100);
}

export function formatDate(value?: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export const statusLabel: Record<string, string> = {
  draft: "Draft",
  awaiting_payment: "Fee due",
  in_review: "With the notary",
  approved: "Notarised",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const statusTone: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600",
  awaiting_payment: "bg-amber-soft text-amber-strong",
  in_review: "bg-seal-100 text-seal-600",
  approved: "bg-emerald-100 text-emerald-700",
  rejected: "bg-red-100 text-red-700",
  cancelled: "bg-slate-100 text-slate-500",
};
