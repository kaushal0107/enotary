import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api";
import { formatDate, rupees } from "../lib/format";
import { Button, Card, EmptyState, Spinner, StatusBadge } from "../components/ui";

interface Row {
  id: number;
  reference: string;
  status: string;
  service_name: string;
  fee_amount: number;
  created_at: string;
}

export function MyRequests() {
  const [items, setItems] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .myRequests()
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

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">My requests</h1>
        <Link to="/services">
          <Button>New request</Button>
        </Link>
      </div>

      {items.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="Nothing here yet"
            body="Pick a service and we will walk you through documents, fee and review."
            action={
              <Link to="/services">
                <Button>Browse services</Button>
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="mt-8 space-y-4">
          {items.map((row) => (
            <li key={row.id}>
              <Link to={`/requests/${row.id}`}>
                <Card className="p-5 transition-shadow hover:shadow-md">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-xs text-slate-400">{row.reference}</p>
                      <h2 className="mt-1 text-lg font-semibold text-slate-900">{row.service_name}</h2>
                      <p className="mt-1 text-sm text-slate-500">
                        {formatDate(row.created_at)} · {rupees(row.fee_amount)}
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
    </div>
  );
}
