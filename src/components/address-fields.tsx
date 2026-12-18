import { FormField } from "@/components/form-field";
import { UseMyLocation } from "@/components/use-my-location";
import { INDIAN_STATES } from "@/lib/india";

/**
 * The delivery address fieldset shared by checkout and the subscribe page. Field names match
 * addressSchema (src/lib/validation/checkout.ts), which validates them again on the server.
 * Test ids are "<prefix>-<field>".
 */
export function AddressFields({
  errors,
  testIdPrefix = "checkout",
}: {
  errors: Record<string, string>;
  testIdPrefix?: string;
}) {
  return (
    <fieldset className="space-y-4">
      <legend className="font-display text-xl font-semibold">
        Delivery address
      </legend>
      <UseMyLocation testIdPrefix={testIdPrefix} />
      <FormField
        label="Full name"
        name="fullName"
        autoComplete="name"
        error={errors.fullName}
        testId={`${testIdPrefix}-fullName`}
      />
      <FormField
        label="Phone"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        hint="10 digits; you can start with +91."
        error={errors.phone}
        testId={`${testIdPrefix}-phone`}
      />
      <FormField
        label="Address line 1"
        name="line1"
        autoComplete="address-line1"
        error={errors.line1}
        testId={`${testIdPrefix}-line1`}
      />
      <FormField
        label="Address line 2"
        name="line2"
        autoComplete="address-line2"
        required={false}
        error={errors.line2}
        testId={`${testIdPrefix}-line2`}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="City"
          name="city"
          autoComplete="address-level2"
          error={errors.city}
          testId={`${testIdPrefix}-city`}
        />
        <div>
          <label htmlFor="field-state" className="block text-sm font-medium">
            State
          </label>
          <select
            id="field-state"
            name="state"
            required
            defaultValue=""
            autoComplete="address-level1"
            aria-invalid={errors.state ? true : undefined}
            aria-describedby={errors.state ? "field-state-error" : undefined}
            data-testid={`${testIdPrefix}-state`}
            className="mt-1 block min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2 text-brown focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brown aria-invalid:border-coffee"
          >
            <option value="" disabled>
              Choose a state
            </option>
            {INDIAN_STATES.map((state) => (
              <option key={state} value={state}>
                {state}
              </option>
            ))}
          </select>
          {errors.state && (
            <p
              id="field-state-error"
              className="mt-1 text-sm text-coffee"
              data-testid="state-error"
            >
              {errors.state}
            </p>
          )}
        </div>
      </div>
      <FormField
        label="Pincode"
        name="pincode"
        inputMode="numeric"
        maxLength={6}
        autoComplete="postal-code"
        error={errors.pincode}
        testId={`${testIdPrefix}-pincode`}
      />
    </fieldset>
  );
}
