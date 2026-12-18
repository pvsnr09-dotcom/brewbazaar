"use client";

import { useHydrated } from "@/lib/use-hydrated";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { roastLevelLabel } from "@/lib/labels";
import { slugify } from "@/lib/slug";
import { TASTE_NOTES } from "@/lib/taste-notes";
import {
  type ProductFormField,
  parseProductForm,
  ROAST_LEVELS,
} from "@/lib/validation/product";

/** Values shown in the form; numbers are text, prices are rupees ("349.50"). */
export type ProductFormValues = {
  name: string;
  slug: string;
  type: "TEA" | "COFFEE";
  origin: string;
  description: string;
  tasteNotes: string[];
  roastLevel: string;
  imageUrl: string;
  brewWaterMl: string;
  brewTempC: string;
  brewTimeSec: string;
  price100: string;
  stock100: string;
  price250: string;
  stock250: string;
  /** Minimum (floor) prices in rupees; blank → 50% of the price. */
  min100: string;
  min250: string;
  youtubeUrl: string;
};

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  name: "",
  slug: "",
  type: "TEA",
  origin: "",
  description: "",
  tasteNotes: [],
  roastLevel: "",
  imageUrl: "",
  brewWaterMl: "200",
  brewTempC: "90",
  brewTimeSec: "180",
  price100: "",
  stock100: "",
  price250: "",
  stock250: "",
  min100: "",
  min250: "",
  youtubeUrl: "",
};

type Errors = Partial<Record<ProductFormField | "form", string>>;

const INPUT =
  "mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-brown focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown aria-invalid:border-coffee";

/** Reads { fieldErrors } from an API error body. */
function readFieldErrors(body: unknown): Errors {
  if (!body || typeof body !== "object" || !("fieldErrors" in body)) return {};
  const raw = (body as { fieldErrors: unknown }).fieldErrors;
  if (!raw || typeof raw !== "object") return {};
  const errors: Errors = {};
  for (const [key, value] of Object.entries(raw))
    if (typeof value === "string") errors[key as ProductFormField] = value;
  return errors;
}

function Field({
  name,
  label,
  error,
  hint,
  children,
}: {
  name: string;
  label: string;
  error?: string;
  hint?: string;
  children: (props: {
    id: string;
    "aria-invalid": true | undefined;
    "aria-describedby": string | undefined;
  }) => React.ReactNode;
}) {
  const id = `product-${name}`;
  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      {children({
        id,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
      })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-brown-muted">
          {hint}
        </p>
      )}
      {error && (
        <p
          id={`${id}-error`}
          className="mt-1 text-sm text-coffee"
          data-testid={`product-${name}-error`}
        >
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Create (POST /api/admin/products) or edit (PATCH /api/admin/products/<id>) a product.
 * Validated here with the same parser the server uses; the server checks everything again.
 * On create the slug follows the name until the admin edits it; on edit it is shown but fixed.
 */
export function ProductForm({
  mode,
  productId,
  initial,
  aiAvailable = true,
}: {
  mode: "create" | "edit";
  productId?: string;
  initial: ProductFormValues;
  /** false: no AI key on the server, so saves get the rules check only. */
  aiAvailable?: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [slug, setSlug] = useState(initial.slug);
  const [slugEdited, setSlugEdited] = useState(mode === "edit");
  const [type, setType] = useState(initial.type);
  const [errors, setErrors] = useState<Errors>({});
  const hydrated = useHydrated();
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function values(form: HTMLFormElement) {
    const data = new FormData(form);
    const text = (key: string) => String(data.get(key) ?? "");
    return {
      name,
      ...(mode === "create" ? { slug } : {}),
      type,
      origin: text("origin"),
      description: text("description"),
      tasteNotes: data.getAll("tasteNotes").map(String),
      roastLevel: type === "COFFEE" ? text("roastLevel") : "",
      imageUrl: text("imageUrl"),
      brewWaterMl: text("brewWaterMl"),
      brewTempC: text("brewTempC"),
      brewTimeSec: text("brewTimeSec"),
      price100: text("price100"),
      stock100: text("stock100"),
      price250: text("price250"),
      stock250: text("stock250"),
      min100: text("min100"),
      min250: text("min250"),
      youtubeUrl: text("youtubeUrl"),
      confirmPrice: data.get("confirmPrice") === "on",
    };
  }

  // After errors render, move focus to the first invalid field in page order.
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick === 0) return;
    formRef.current
      ?.querySelector<HTMLElement>('[aria-invalid="true"]')
      ?.focus();
  }, [focusTick]);
  const focusFirstError = (next: Errors) => {
    if (Object.keys(next).some((key) => key !== "form"))
      setFocusTick((tick) => tick + 1);
  };

  async function submit(form: HTMLFormElement) {
    const body = values(form);
    const checked = parseProductForm(body, mode);
    if (!checked.success) {
      setErrors(checked.fieldErrors);
      focusFirstError(checked.fieldErrors);
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const response = await fetch(
        mode === "create"
          ? "/api/admin/products"
          : `/api/admin/products/${productId}`,
        {
          method: mode === "create" ? "POST" : "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const result: unknown = await response.json().catch(() => null);
      if (response.ok) {
        const saved =
          result && typeof result === "object" && "slug" in result
            ? String((result as { slug: unknown }).slug)
            : "";
        // The list is a dynamic page, so this navigation fetches it fresh.
        router.push(`/admin/products?saved=${encodeURIComponent(saved)}`);
        return; // keep the button disabled while the list loads
      }
      if (response.status === 401) {
        router.push("/login?next=%2Fadmin%2Fproducts");
        return;
      }
      const next = readFieldErrors(result);
      if (Object.keys(next).length === 0)
        next.form =
          response.status === 403 || response.status === 404
            ? "You can't change this product."
            : "Couldn't save. Try again.";
      setErrors(next);
      focusFirstError(next);
    } catch {
      setErrors({ form: "Couldn't reach the server. Try again." });
    }
    setBusy(false);
  }

  const errorCount = Object.keys(errors).length;

  return (
    <form
      ref={formRef}
      method="post"
      noValidate
      data-testid="product-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(event.currentTarget);
      }}
      className="space-y-8"
    >
      {errorCount > 0 && (
        <div
          role="alert"
          data-testid="product-form-error"
          className="rounded-xl border border-coffee/40 bg-coffee/10 p-4 text-sm"
        >
          {errors.form ??
            `Check ${errorCount === 1 ? "the highlighted field" : `the ${errorCount} highlighted fields`}.`}
        </div>
      )}

      <fieldset className="space-y-4">
        <legend className="font-display text-xl font-semibold">Product</legend>
        <Field name="name" label="Name" error={errors.name}>
          {(props) => (
            <input
              {...props}
              name="name"
              value={name}
              maxLength={80}
              // Read-only until hydrated, so early typing isn't merged on hydration.
              readOnly={!hydrated}
              data-testid="product-name"
              onChange={(event) => {
                setName(event.target.value);
                if (!slugEdited) setSlug(slugify(event.target.value));
              }}
              className={INPUT}
            />
          )}
        </Field>

        {mode === "create" ? (
          <Field
            name="slug"
            label="Web address (slug)"
            error={errors.slug}
            hint="Made from the name. It becomes /products/<slug> and can't change after you create the product."
          >
            {(props) => (
              <input
                {...props}
                name="slug"
                value={slug}
                maxLength={60}
                // Read-only until hydrated, so early typing isn't merged on hydration.
                readOnly={!hydrated}
                data-testid="product-slug"
                onChange={(event) => {
                  setSlugEdited(true);
                  setSlug(event.target.value);
                }}
                className={INPUT}
              />
            )}
          </Field>
        ) : (
          <div>
            <p className="text-sm font-medium">Web address (slug)</p>
            <p
              className="mt-1 text-brown-muted"
              data-testid="product-slug-fixed"
            >
              /products/{slug}{" "}
              <span className="text-xs">(fixed after creation)</span>
            </p>
          </div>
        )}

        <fieldset>
          <legend className="text-sm font-medium">Type</legend>
          <div className="mt-1 flex gap-3">
            {(["TEA", "COFFEE"] as const).map((value) => (
              <label
                key={value}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-4 has-checked:border-brown has-focus-visible:outline-2 has-focus-visible:outline-brown"
              >
                <input
                  type="radio"
                  name="type"
                  value={value}
                  checked={type === value}
                  onChange={() => setType(value)}
                  data-testid={`product-type-${value.toLowerCase()}`}
                  className="h-4 w-4 accent-brown"
                />
                {value === "TEA" ? "Tea" : "Coffee"}
              </label>
            ))}
          </div>
        </fieldset>

        {type === "COFFEE" && (
          <Field
            name="roastLevel"
            label="Roast level"
            error={errors.roastLevel}
          >
            {(props) => (
              <select
                {...props}
                name="roastLevel"
                defaultValue={initial.roastLevel}
                data-testid="product-roast"
                className={INPUT}
              >
                <option value="">Choose a roast</option>
                {ROAST_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {roastLevelLabel(level)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}

        <Field
          name="origin"
          label="Origin"
          error={errors.origin}
          hint='Country first, then region: "India, Darjeeling". Use "&" for blends: "India & Brazil".'
        >
          {(props) => (
            <input
              {...props}
              name="origin"
              defaultValue={initial.origin}
              maxLength={80}
              data-testid="product-origin"
              className={INPUT}
            />
          )}
        </Field>

        <Field
          name="description"
          label="Description"
          error={errors.description}
        >
          {(props) => (
            <textarea
              {...props}
              name="description"
              rows={3}
              maxLength={600}
              defaultValue={initial.description}
              data-testid="product-description"
              className={INPUT}
            />
          )}
        </Field>

        <fieldset
          aria-describedby={
            errors.tasteNotes ? "product-tasteNotes-error" : "taste-notes-hint"
          }
        >
          <legend className="text-sm font-medium">Taste notes</legend>
          <p id="taste-notes-hint" className="text-xs text-brown-muted">
            Pick 2 to 6.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {TASTE_NOTES.map((note) => (
              <label
                key={note}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-white px-3 has-checked:border-brown has-checked:bg-cream-deep has-focus-visible:outline-2 has-focus-visible:outline-brown"
              >
                <input
                  type="checkbox"
                  name="tasteNotes"
                  value={note}
                  defaultChecked={initial.tasteNotes.includes(note)}
                  aria-invalid={errors.tasteNotes ? true : undefined}
                  data-testid={`product-note-${note}`}
                  className="h-4 w-4 accent-brown"
                />
                {note}
              </label>
            ))}
          </div>
          {errors.tasteNotes && (
            <p
              id="product-tasteNotes-error"
              className="mt-1 text-sm text-coffee"
              data-testid="product-tasteNotes-error"
            >
              {errors.tasteNotes}
            </p>
          )}
        </fieldset>

        <Field
          name="imageUrl"
          label="Image URL (optional)"
          error={errors.imageUrl}
          hint="A full https:// address. Leave it empty to use the built-in image for this type and roast."
        >
          {(props) => (
            <input
              {...props}
              name="imageUrl"
              type="url"
              inputMode="url"
              defaultValue={initial.imageUrl}
              maxLength={500}
              data-testid="product-image"
              className={INPUT}
            />
          )}
        </Field>

        <Field
          name="youtubeUrl"
          label="Brewing video (optional)"
          error={errors.youtubeUrl}
          hint="A youtube.com/watch?v=, youtu.be/, youtube.com/shorts/ or youtube.com/embed/ link. Only the video ID is stored."
        >
          {(props) => (
            <input
              {...props}
              name="youtubeUrl"
              type="url"
              inputMode="url"
              defaultValue={initial.youtubeUrl}
              maxLength={300}
              data-testid="product-youtube"
              className={INPUT}
            />
          )}
        </Field>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-display text-xl font-semibold">
          Brewing guide
        </legend>
        <div className="grid gap-4 sm:grid-cols-3">
          {(
            [
              ["brewWaterMl", "Water (ml)", "50–1000"],
              ["brewTempC", "Temperature (°C)", "60–100"],
              ["brewTimeSec", "Steeping time (seconds)", "30–600"],
            ] as const
          ).map(([field, label, hint]) => (
            <Field
              key={field}
              name={field}
              label={label}
              hint={hint}
              error={errors[field]}
            >
              {(props) => (
                <input
                  {...props}
                  name={field}
                  inputMode="numeric"
                  defaultValue={initial[field]}
                  data-testid={`product-${field}`}
                  className={INPUT}
                />
              )}
            </Field>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className="font-display text-xl font-semibold">
          Packs, prices and stock
        </legend>
        <p className="text-sm text-brown-muted">
          Prices in rupees. The 250 g price must be more than the 100 g price
          and less than 2.5× it. The minimum price is the wrong-price guard: no
          order is ever charged below it (blank = 50% of the price).
        </p>
        {([100, 250] as const).map((size) => (
          <div key={size} className="grid gap-4 sm:grid-cols-3">
            <Field
              name={`price${size}`}
              label={`${size} g price (₹)`}
              error={errors[`price${size}`]}
            >
              {(props) => (
                <input
                  {...props}
                  name={`price${size}`}
                  inputMode="decimal"
                  placeholder="e.g. 349 or 349.50"
                  defaultValue={initial[`price${size}`]}
                  data-testid={`product-price${size}`}
                  className={INPUT}
                />
              )}
            </Field>
            <Field
              name={`min${size}`}
              label={`${size} g minimum price (₹)`}
              error={errors[`min${size}`]}
            >
              {(props) => (
                <input
                  {...props}
                  name={`min${size}`}
                  inputMode="decimal"
                  placeholder="50% of the price"
                  defaultValue={initial[`min${size}`]}
                  data-testid={`product-min${size}`}
                  className={INPUT}
                />
              )}
            </Field>
            <Field
              name={`stock${size}`}
              label={`${size} g stock`}
              error={errors[`stock${size}`]}
            >
              {(props) => (
                <input
                  {...props}
                  name={`stock${size}`}
                  inputMode="numeric"
                  defaultValue={initial[`stock${size}`]}
                  data-testid={`product-stock${size}`}
                  className={INPUT}
                />
              )}
            </Field>
          </div>
        ))}
        <div>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              name="confirmPrice"
              id="product-confirmPrice"
              aria-invalid={errors.confirmPrice ? true : undefined}
              aria-describedby={
                errors.confirmPrice ? "product-confirmPrice-error" : undefined
              }
              data-testid="product-confirmPrice"
              className="size-5 accent-brown focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brown"
            />
            Confirm: these prices are right, even if they look unusual
          </label>
          {!aiAvailable && (
            <p
              className="mt-1 text-xs text-brown-muted"
              data-testid="ai-check-unavailable"
            >
              AI check unavailable; rules check only.
            </p>
          )}
          {errors.confirmPrice && (
            <p
              id="product-confirmPrice-error"
              role="alert"
              className="mt-1 text-sm text-coffee"
              data-testid="product-confirmPrice-error"
            >
              {errors.confirmPrice}
            </p>
          )}
        </div>
      </fieldset>

      <button
        type="submit"
        disabled={busy || !hydrated}
        data-testid="product-save"
        className="min-h-11 w-full rounded-full bg-brown px-6 py-3 font-semibold text-cream hover:bg-brown/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brown disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
      >
        {busy
          ? "Saving…"
          : mode === "create"
            ? "Create product"
            : "Save changes"}
      </button>
    </form>
  );
}
