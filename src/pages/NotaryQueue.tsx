import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate, rupees } from "../lib/format";
import { Card, EmptyState, Spinner, StatusBadge } from "../components/ui";

interface Row {
  id: number;
  reference: string;
  status: string;
  service_name: string;
  applicant_name: string;
  applicant_email: string;
  fee_amount: number;
  submitted_at: string | null;
}

export function NotaryQueue() {
  const [items, setItems] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .queue()
      .then((data) => setItems((data as { items: Row[] }).items))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  const pending = items.filter((row) => row.status === "in_review");
  const decided = items.filter((row) => row.status !== "in_review");

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Review queue</h1>
      <p className="mt-2 text-slate-500">
        {pending.length} awaiting a decision, oldest first.
      </p>

      {pending.length === 0 ? (
        <div className="mt-8">
          <EmptyState title="Queue is clear" body="Nothing is waiting on a notary right now." />
        </div>
      ) : (
        <ul className="mt-8 space-y-4">
          {pending.map((row) => (
            <li key={row.id}>
              <Link to={`/requests/${row.id}`}>
                <Card className="p-5 transition-shadow hover:shadow-md">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs text-slate-400">{row.reference}</p>
                      <h2 className="mt-1 text-lg font-semibold text-slate-900">{row.service_name}</h2>
                      <p className="mt-1 text-sm text-slate-500">
                        {row.applicant_name} · {row.applicant_email}
                      </p>
                      <p className="text-sm text-slate-400">
                        Submitted {formatDate(row.submitted_at)} · {rupees(row.fee_amount)}
                      </p>
                    </div>
                    <StatusBadge status={row.status} />
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {decided.length > 0 && (
        <>
          <h2 className="mt-12 text-xl font-semibold text-slate-900">Recently decided</h2>
          <ul className="mt-4 space-y-3">
            {decided.slice(0, 10).map((row) => (
              <li key={row.id}>
                <Link to={`/requests/${row.id}`}>
                  <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <span className="text-sm text-slate-600">
                      <span className="font-mono text-xs text-slate-400">{row.reference}</span>{" "}
                      {row.service_name}
                    </span>
                    <StatusBadge status={row.status} />
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
