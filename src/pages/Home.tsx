import { Link } from "react-router-dom";
import { Button, Card } from "../components/ui";

const steps = [
  { n: "01", title: "Pick a service", body: "Affidavit, agreement, power of attorney or a true copy." },
  { n: "02", title: "Upload documents", body: "Attach drafts and ID proof. PDF, JPEG or PNG." },
  { n: "03", title: "Pay the fee", body: "Statutory fee online. No cash, no agent, no queue." },
  { n: "04", title: "Notary reviews", body: "A registered notary verifies and returns a decision." },
];

export function Home() {
  return (
    <>
      <section className="border-b border-slate-100 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-seal-600">
            Notarisation, online
          </p>
          <h1 className="mt-4 max-w-2xl text-4xl font-bold leading-tight tracking-tight text-slate-900 sm:text-5xl">
            Stop losing a day at the court for a signature.
          </h1>
          <p className="mt-4 max-w-xl text-lg text-slate-500">
            Submit your documents, pay the fee, and have a registered notary review and attest
            them. Track the whole thing by reference number.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/services">
              <Button>Start a request</Button>
            </Link>
            <Link to="/login">
              <Button variant="ghost">Track an existing one</Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-2xl font-semibold text-slate-900">How it works</h2>
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step) => (
            <Card key={step.n} className="p-6">
              <span className="text-sm font-semibold text-seal-500">{step.n}</span>
              <h3 className="mt-3 text-lg font-semibold text-slate-900">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">{step.body}</p>
            </Card>
          ))}
        </div>
      </section>
    </>
  );
}
