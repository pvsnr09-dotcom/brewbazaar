import { FormField } from "@/components/form-field";

/**
 * The mock-card fieldset shared by checkout and the subscribe page. The server validates the card
 * again (cardSchema) and never stores it. Test ids are "<prefix>-<field>".
 */
export function CardFields({
  errors,
  testIdPrefix = "checkout",
}: {
  errors: Record<string, string>;
  testIdPrefix?: string;
}) {
  return (
    <fieldset className="space-y-4">
      <legend className="font-display text-xl font-semibold">
        Payment (test mode)
      </legend>
      <p className="text-sm text-brown-muted" id="test-card-help">
        No real money is charged. Use <strong>4242 4242 4242 4242</strong>{" "}
        (approved) or <strong>4000 0000 0000 0002</strong> (declined), any
        future expiry and any 3-digit code.
      </p>
      <FormField
        label="Card number"
        name="cardNumber"
        inputMode="numeric"
        autoComplete="cc-number"
        maxLength={23}
        error={errors.cardNumber}
        testId={`${testIdPrefix}-cardNumber`}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          label="Expiry (MM/YY)"
          name="expiry"
          inputMode="numeric"
          autoComplete="cc-exp"
          maxLength={5}
          placeholder="MM/YY"
          error={errors.expiry}
          testId={`${testIdPrefix}-expiry`}
        />
        <FormField
          label="Security code (CVC)"
          name="cvc"
          inputMode="numeric"
          autoComplete="cc-csc"
          maxLength={4}
          error={errors.cvc}
          testId={`${testIdPrefix}-cvc`}
        />
      </div>
    </fieldset>
  );
}
