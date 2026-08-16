import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, RequestError } from "../lib/api";
import { rupees } from "../lib/format";
import { Button, Card, Field, Input, Spinner, Textarea } from "../components/ui";
import { useAuth } from "../hooks/useAuth";

interface Service {
  id: number;
  slug: string;
  name: string;
  description: string;
  required_documents: string[];
  fee_amount: number;
  turnaround_days: number;
}

export function Services() {
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [chosen, setChosen] = useState<Service | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    api
      .services()
      .then((data) => setServices((data as { items: Service[] }).items))
      .finally(() => setLoading(false));
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chosen) return;
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const form = new FormData(event.currentTarget);

    try {
      const created = (await api.createRequest({
        serviceSlug: chosen.slug,
        applicantName: String(form.get("applicantName")),
        applicantPhone: String(form.get("applicantPhone")),
        purpose: String(form.get("purpose")),
      })) as { id: number };
      navigate(`/requests/${created.id}`);
    } catch (caught) {
      if (caught instanceof RequestError) {
        setFieldErrors(caught.fieldErrors);
        setError(Object.keys(caught.fieldErrors).length ? null : caught.message);
      } else {
        setError("Could not start that request.");
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Notary services</h1>
      <p className="mt-2 text-slate-500">Choose what you need attested. Fees are statutory.</p>

      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        {services.map((service) => (
          <Card key={service.id} className="p-6">
            <div className="flex items-start justify-between gap-4">
              <h2 className="text-lg font-semibold text-slate-900">{service.name}</h2>
              <p className="whitespace-nowrap text-lg font-semibold text-slate-900">
                {rupees(service.fee_amount)}
              </p>
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">{service.description}</p>

            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">
              You will need
            </p>
            <ul className="mt-2 space-y-1 text-sm text-slate-600">
              {service.required_documents.map((doc) => (
                <li key={doc}>· {doc}</li>
              ))}
            </ul>

            <div className="mt-5 flex items-center justify-between">
              <span className="text-xs text-slate-400">
                Usually {service.turnaround_days} working {service.turnaround_days === 1 ? "day" : "days"}
              </span>
              <Button
                onClick={() => {
                  if (!user) return navigate("/login", { state: { from: "/services" } });
                  setChosen(service);
                }}
              >
                Start
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {chosen && (
        <Card className="mt-10 p-6">
          <h2 className="text-xl font-semibold text-slate-900">{chosen.name}</h2>
          <p className="mt-1 text-sm text-slate-500">
            Fee {rupees(chosen.fee_amount)}, payable after you attach documents.
          </p>

          <form onSubmit={submit} className="mt-6 space-y-5">
            <Field label="Applicant name" error={fieldErrors.applicantName}>
              {(props) => (
                <Input {...props} name="applicantName" defaultValue={user?.fullName} required />
              )}
            </Field>
            <Field label="Contact phone" error={fieldErrors.applicantPhone}>
              {(props) => <Input {...props} name="applicantPhone" required />}
            </Field>
            <Field
              label="What is this for?"
              hint="The notary reads this before deciding."
              error={fieldErrors.purpose}
            >
              {(props) => <Textarea {...props} name="purpose" required />}
            </Field>

            {error && (
              <p role="alert" className="text-sm text-red-600">
                {error}
              </p>
            )}

            <div className="flex gap-3">
              <Button type="submit" disabled={busy}>
                {busy ? "Creating…" : "Create request"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => setChosen(null)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
