import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { api, fetchDocument, isDemo, RequestError } from "../lib/api";
import { formatDate, rupees } from "../lib/format";
import { Button, Card, Spinner, StatusBadge } from "../components/ui";
import { useAuth } from "../hooks/useAuth";

interface Detail {
  id: number;
  reference: string;
  status: string;
  service_name: string;
  applicant_name: string;
  applicant_phone: string;
  purpose: string;
  fee_amount: number;
  decision_note: string | null;
  created_at: string;
  documents: Array<{ id: number; original_name: string; mime_type: string; size_bytes: number; kind: string }>;
  payments: Array<{ id: number; order_id: string; status: string; amount: number }>;
  timeline: Array<{ id: number; action: string; note: string | null; created_at: string }>;
}

export function RequestDetail() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    api
      .getRequest(id)
      .then((data) => setDetail(data as Detail))
      .catch(() => setDetail(null))
      .finally(() => setLoading(false));
  }, [id]);

  useEffect(load, [load]);

  async function attach(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !detail) return;
    setBusy(true);
    setNotice(null);
    const form = new FormData();
    form.append("file", file);
    form.append("kind", "supporting");
    try {
      await api.uploadDocument(detail.id, form);
      load();
    } catch (error) {
      setNotice(error instanceof RequestError ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function run(action: () => Promise<unknown>, success?: string) {
    setBusy(true);
    setNotice(null);
    try {
      await action();
      setNotice(success ?? null);
      load();
    } catch (error) {
      setNotice(error instanceof RequestError ? error.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }

  async function open(documentId: number) {
    setNotice(null);
    const tab = window.open("", "_blank");
    try {
      const url = URL.createObjectURL(await fetchDocument(documentId));
      if (tab) tab.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      tab?.close();
      setNotice(error instanceof RequestError ? error.message : "Could not open that document.");
    }
  }

  async function pay() {
    if (!detail) return;
    setBusy(true);
    setNotice(null);
    try {
      if (isDemo) {
        await api.completeMockPayment(detail.id);
        setNotice("Simulated payment received. Sign in as the notary to review this request.");
        load();
        return;
      }

      const started = (await api.startPayment(detail.id)) as {
        configured: boolean;
        params: Record<string, string>;
      };

      if (!started.configured) {
        await api.completeMockPayment(detail.id);
        setNotice("Paytm keys are not configured, so a signed test transaction was recorded instead.");
        load();
        return;
      }

      const form = document.createElement("form");
      form.method = "POST";
      form.action = "https://securegw-stage.paytm.in/order/process";
      Object.entries(started.params).forEach(([key, value]) => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = key;
        input.value = value;
        form.appendChild(input);
      });
      document.body.appendChild(form);
      form.submit();
    } catch (error) {
      setNotice(error instanceof RequestError ? error.message : "Could not start payment.");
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
  if (!detail) {
    return <p className="mx-auto max-w-4xl px-4 py-24 text-slate-500">That request does not exist.</p>;
  }

  const isNotary = user?.role === "notary";

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-mono text-sm text-slate-400">{detail.reference}</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">
            {detail.service_name}
          </h1>
          <p className="mt-1 text-slate-500">
            Raised {formatDate(detail.created_at)} · fee {rupees(detail.fee_amount)}
          </p>
        </div>
        <StatusBadge status={detail.status} />
      </div>

      {notice && (
        <p role="status" className="mt-6 rounded-xl bg-seal-50 px-4 py-3 text-sm text-seal-600">
          {notice}
        </p>
      )}

      <Card className="mt-8 p-6">
        <h2 className="text-lg font-semibold text-slate-900">Applicant</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-400">Name</dt>
            <dd className="text-slate-800">{detail.applicant_name}</dd>
          </div>
          <div>
            <dt className="text-slate-400">Phone</dt>
            <dd className="text-slate-800">{detail.applicant_phone}</dd>
          </div>
        </dl>
        <p className="mt-4 text-sm text-slate-400">Purpose</p>
        <p className="mt-1 whitespace-pre-line text-slate-700">{detail.purpose}</p>
      </Card>

      <Card className="mt-6 p-6">
        <h2 className="text-lg font-semibold text-slate-900">Documents</h2>
        {detail.documents.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nothing attached yet.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {detail.documents.map((doc) => (
              <li key={doc.id} className="flex items-center justify-between gap-4 rounded-lg bg-slate-50 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">{doc.original_name}</p>
                  <p className="text-xs text-slate-400">
                    {doc.kind} · {(doc.size_bytes / 1024).toFixed(0)} KB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => open(doc.id)}
                  className="whitespace-nowrap text-sm font-medium text-seal-600 hover:underline"
                >
                  Open
                </button>
              </li>
            ))}
          </ul>
        )}

        {detail.status === "draft" && !isNotary && (
          <div className="mt-4">
            <label htmlFor="attach" className="mb-1 block text-sm font-semibold text-slate-600">
              Attach a document
            </label>
            <input
              id="attach"
              ref={fileRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              onChange={attach}
              disabled={busy}
              className="block w-full text-sm text-slate-500 file:mr-3 file:rounded-full file:border-0 file:bg-slate-100 file:px-4 file:py-2 file:text-sm file:font-medium"
            />
            <p className="mt-1 text-xs text-slate-400">PDF, JPEG or PNG, up to 8 MB.</p>
          </div>
        )}
      </Card>

      <Card className="mt-6 p-6">
        <h2 className="text-lg font-semibold text-slate-900">History</h2>
        <ol className="mt-4 space-y-3">
          {detail.timeline.map((entry) => (
            <li key={entry.id} className="flex gap-3 text-sm">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-seal-500" />
              <div>
                <p className="font-medium capitalize text-slate-800">{entry.action.replace(/_/g, " ")}</p>
                {entry.note && <p className="text-slate-500">{entry.note}</p>}
                <p className="text-xs text-slate-400">{formatDate(entry.created_at)}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <div className="mt-8 flex flex-wrap gap-3">
        {!isNotary && detail.status === "draft" && (
          <>
            <Button onClick={() => run(() => api.submit(detail.id))} disabled={busy}>
              Submit for review
            </Button>
            <Button variant="danger" onClick={() => run(() => api.cancel(detail.id))} disabled={busy}>
              Cancel request
            </Button>
          </>
        )}
        {!isNotary && detail.status === "awaiting_payment" && (
          <Button onClick={pay} disabled={busy}>
            Pay {rupees(detail.fee_amount)}
          </Button>
        )}
        {isNotary && detail.status === "in_review" && (
          <>
            <Button
              onClick={() =>
                run(() => api.approve(detail.id, "Identity and documents verified."), "Approved.")
              }
              disabled={busy}
            >
              Approve and notarise
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                const note = window.prompt("Why is this being rejected? The applicant will see this.");
                if (note && note.trim().length >= 10) run(() => api.reject(detail.id, note.trim()));
                else if (note !== null) setNotice("Give at least ten characters of explanation.");
              }}
            >
              Reject
            </Button>
          </>
        )}
      </div>

      {detail.decision_note && (
        <Card className="mt-6 p-6">
          <h2 className="text-lg font-semibold text-slate-900">Notary's note</h2>
          <p className="mt-2 text-slate-700">{detail.decision_note}</p>
        </Card>
      )}
    </div>
  );
}
