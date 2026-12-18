"use client";

import { useHydrated } from "@/lib/use-hydrated";

import { useState, type FormEvent } from "react";
import { FormField } from "@/components/form-field";

type ApiError = { message?: string; fieldErrors?: Record<string, string> };

async function submitJson(url: string, body: Record<string, unknown>) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json().catch(() => ({}))) as ApiError;
  return { ok: response.ok, status: response.status, data };
}

function useAuthForm(url: string, next: string, fields: string[]) {
  const hydrated = useHydrated();
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(
      fields.map((field) => [field, String(form.get(field) ?? "")]),
    );
    setPending(true);
    setFormError(null);
    setErrors({});
    try {
      const result = await submitJson(url, body);
      if (result.ok) {
        // Full navigation, so every server component re-reads the new session cookie; replace()
        // so Back doesn't return to the form.
        window.location.replace(next);
        return;
      }
      if (result.status === 400 && result.data.fieldErrors)
        setErrors(result.data.fieldErrors);
      else
        setFormError(
          result.data.message ?? "Something went wrong. Please try again.",
        );
    } catch {
      setFormError(
        "Couldn't reach the server. Check your connection and try again.",
      );
    }
    setPending(false);
  }

  return { hydrated, pending, formError, errors, onSubmit };
}

function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      data-testid="form-error"
      className="rounded-lg border border-coffee/40 bg-coffee-soft px-3 py-2 text-sm"
    >
      {message}
    </p>
  );
}

const BUTTON =
  "w-full rounded-full bg-brown px-6 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:opacity-60";

export function LoginForm({ next }: { next: string }) {
  const { hydrated, pending, formError, errors, onSubmit } = useAuthForm(
    "/api/auth/login",
    next,
    ["email", "password"],
  );
  return (
    <form
      method="post"
      onSubmit={onSubmit}
      noValidate
      data-testid="login-form"
      className="space-y-4"
    >
      <FormError message={formError} />
      <FormField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        error={errors.email}
        testId="login-email"
      />
      <FormField
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        error={errors.password}
        testId="login-password"
      />
      <button
        type="submit"
        disabled={pending || !hydrated}
        data-testid="login-submit"
        className={BUTTON}
      >
        {pending ? "Logging in…" : "Log in"}
      </button>
    </form>
  );
}

export function SignupForm({ next }: { next: string }) {
  const { hydrated, pending, formError, errors, onSubmit } = useAuthForm(
    "/api/auth/signup",
    next,
    ["name", "email", "password"],
  );
  return (
    <form
      method="post"
      onSubmit={onSubmit}
      noValidate
      data-testid="signup-form"
      className="space-y-4"
    >
      <FormError message={formError} />
      <FormField
        label="Name"
        name="name"
        autoComplete="name"
        required={false}
        error={errors.name}
        testId="signup-name"
      />
      <FormField
        label="Email"
        name="email"
        type="email"
        autoComplete="email"
        error={errors.email}
        testId="signup-email"
      />
      <FormField
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters."
        error={errors.password}
        testId="signup-password"
      />
      <button
        type="submit"
        disabled={pending || !hydrated}
        data-testid="signup-submit"
        className={BUTTON}
      >
        {pending ? "Creating your account…" : "Create account"}
      </button>
    </form>
  );
}

export function LogoutButton() {
  const [pending, setPending] = useState(false);
  // Before hydration a click would do nothing; keep the button disabled until it works.
  const hydrated = useHydrated();
  async function logOut() {
    setPending(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      // A full page load drops every client-side copy of account pages (Next keeps recently
      // visited routes alive), and replace() means Back can't return to them.
      window.location.replace("/");
    }
  }
  return (
    <button
      type="button"
      onClick={logOut}
      disabled={pending || !hydrated}
      data-testid="logout-button"
      className="min-h-11 rounded-full border border-brown px-5 text-sm font-semibold hover:bg-cream-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown disabled:opacity-60"
    >
      {pending ? "Logging out…" : "Log out"}
    </button>
  );
}
