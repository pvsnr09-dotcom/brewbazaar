"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { readErrorMessage } from "@/lib/cart-events";

type Status = {
  kind: "busy" | "done" | "warn" | "error";
  text: string;
};

const noSubscribe = () => () => {};
const hasGeolocation = () =>
  typeof navigator !== "undefined" && "geolocation" in navigator;

const UNAVAILABLE =
  "The location service isn't available right now. Type your address instead.";

function readNullableString(body: unknown, key: string): string | null {
  if (body && typeof body === "object" && key in body) {
    const value: unknown = (body as Record<string, unknown>)[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  }
  return null;
}

/** Sets a field of the surrounding form; fields stay editable. Returns whether it was set. */
function setField(
  form: HTMLFormElement,
  name: string,
  value: string | null,
): boolean {
  if (!value) return false;
  const field = form.elements.namedItem(name);
  if (field instanceof HTMLSelectElement) {
    if (![...field.options].some((option) => option.value === value))
      return false;
    field.value = value;
    return true;
  }
  if (field instanceof HTMLInputElement) {
    field.value = value;
    return true;
  }
  return false;
}

/**
 * "Use my location": browser geolocation (10 s timeout) → our /api/geo/reverse route →
 * OpenStreetMap Nominatim. Fills city, pincode and state in the surrounding form and never
 * clears what the user typed. Hidden when the browser has no geolocation; manual entry always
 * works.
 */
export function UseMyLocation({ testIdPrefix }: { testIdPrefix: string }) {
  const supported = useSyncExternalStore(
    noSubscribe,
    hasGeolocation,
    () => false,
  );
  const button = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState<Status | null>(null);

  if (!supported) return null;

  async function lookup(lat: number, lon: number) {
    const form = button.current?.form;
    if (!form) return;
    const query = new URLSearchParams({
      lat: lat.toFixed(3),
      lon: lon.toFixed(3),
    });
    let body: unknown = null;
    try {
      const response = await fetch(`/api/geo/reverse?${query.toString()}`, {
        cache: "no-store",
      });
      body = await response.json().catch(() => null);
      if (!response.ok) {
        setStatus({ kind: "error", text: readErrorMessage(body, UNAVAILABLE) });
        return;
      }
    } catch {
      setStatus({ kind: "error", text: UNAVAILABLE });
      return;
    }

    const city = setField(form, "city", readNullableString(body, "city"));
    const pincode = setField(
      form,
      "pincode",
      readNullableString(body, "pincode"),
    );
    setField(form, "state", readNullableString(body, "state"));

    if (!city && !pincode) {
      setStatus({
        kind: "warn",
        text: "We couldn't find an address for your location. Type it instead.",
      });
    } else if (!pincode) {
      setStatus({
        kind: "warn",
        text: "We filled in your city, but couldn't find your pincode. Please type it.",
      });
      const field = form.elements.namedItem("pincode");
      if (field instanceof HTMLInputElement) field.focus();
    } else {
      setStatus({
        kind: "done",
        text: "We filled in your city and pincode. Check them before you continue.",
      });
    }
  }

  function locate() {
    setStatus({ kind: "busy", text: "Finding your location…" });
    navigator.geolocation.getCurrentPosition(
      (position) =>
        void lookup(position.coords.latitude, position.coords.longitude),
      (error) => {
        const text =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied. You can type your address instead."
            : error.code === error.TIMEOUT
              ? "Finding your location took too long. Try again or type your address."
              : "Your device couldn't find your location. Type your address instead.";
        setStatus({ kind: "error", text });
      },
      { timeout: 10_000, maximumAge: 5 * 60_000, enableHighAccuracy: false },
    );
  }

  return (
    <div className="rounded-xl border border-line bg-white/60 p-4 text-sm">
      <button
        ref={button}
        type="button"
        onClick={locate}
        disabled={status?.kind === "busy"}
        data-testid={`${testIdPrefix}-use-location`}
        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-brown px-4 py-2 font-semibold hover:bg-brown/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown disabled:cursor-wait disabled:opacity-60"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
        Use my location
      </button>
      <p
        role="status"
        aria-live="polite"
        data-testid={`${testIdPrefix}-location-status`}
        data-kind={status?.kind}
        className={`mt-2 ${status?.kind === "error" || status?.kind === "warn" ? "text-coffee" : "text-brown-muted"}`}
      >
        {status?.text}
      </p>
      <p className="mt-1 text-xs text-brown-muted">
        Fills city, state and pincode. Address data ©{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          className="underline underline-offset-2"
          target="_blank"
          rel="noreferrer"
        >
          OpenStreetMap contributors
        </a>
        .
      </p>
    </div>
  );
}
