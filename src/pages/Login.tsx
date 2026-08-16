import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { RequestError } from "../lib/api";
import { Button, Card, Field, Input } from "../components/ui";

export function Login({ mode = "signin" }: { mode?: "signin" | "signup" }) {
  const { login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: string } };

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    const form = new FormData(event.currentTarget);

    try {
      if (mode === "signup") {
        await register({
          fullName: String(form.get("fullName")),
          email: String(form.get("email")),
          phone: String(form.get("phone")),
          password: String(form.get("password")),
        });
      } else {
        await login(String(form.get("email")), String(form.get("password")));
      }
      navigate(location.state?.from ?? "/services");
    } catch (caught) {
      if (caught instanceof RequestError) {
        setFieldErrors(caught.fieldErrors);
        setError(Object.keys(caught.fieldErrors).length ? null : caught.message);
      } else {
        setError("Could not sign you in.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">
        {mode === "signup" ? "Create an account" : "Sign in"}
      </h1>

      <Card className="mt-8 p-6">
        <div className="mb-6 rounded-xl bg-seal-50 px-4 py-3 text-sm text-seal-600">
          <p className="font-semibold">Seeded accounts</p>
          <p className="mt-1">citizen@example.com and notary@example.com, password <code>password123</code></p>
        </div>

        <form onSubmit={submit} className="space-y-4">
          {mode === "signup" && (
            <>
              <Field label="Full name" error={fieldErrors.fullName}>
                {(props) => <Input {...props} name="fullName" autoComplete="name" required />}
              </Field>
              <Field label="Phone" error={fieldErrors.phone}>
                {(props) => <Input {...props} name="phone" autoComplete="tel" required />}
              </Field>
            </>
          )}

          <Field label="Email" error={fieldErrors.email}>
            {(props) => <Input {...props} name="email" type="email" autoComplete="email" required />}
          </Field>

          <Field
            label="Password"
            hint={mode === "signup" ? "At least eight characters." : undefined}
            error={fieldErrors.password}
          >
            {(props) => (
              <Input
                {...props}
                name="password"
                type="password"
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                required
              />
            )}
          </Field>

          {error && (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          )}

          <Button block type="submit" disabled={busy}>
            {busy ? "Working…" : mode === "signup" ? "Create account" : "Sign in"}
          </Button>
        </form>
      </Card>

      <p className="mt-6 text-center text-sm text-slate-500">
        {mode === "signup" ? (
          <>Already registered? <Link to="/login" className="text-seal-600 hover:underline">Sign in</Link></>
        ) : (
          <>New here? <Link to="/signup" className="text-seal-600 hover:underline">Create an account</Link></>
        )}
      </p>
    </div>
  );
}
