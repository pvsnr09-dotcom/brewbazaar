import { expect, type Page, test } from "@playwright/test";
import { fixtures, logIn } from "./fixtures";

/**
 * 7b "Use my location": a "Use my location" button fills the city and pincode in the address
 * form from the browser's location. Geolocation is mocked by Playwright; the server route is
 * stubbed except in the last test, which makes one real Nominatim lookup.
 */

const BENGALURU = { latitude: 12.9758, longitude: 77.6045 };

test.use({ geolocation: BENGALURU, permissions: ["geolocation"] });

async function openCheckout(page: Page) {
  await logIn(page, fixtures().users.locator);
  await page.goto("/checkout");
  await expect(page.getByTestId("checkout-form")).toBeVisible();
}

function stubLookup(page: Page, status: number, body: unknown) {
  return page.route("**/api/geo/reverse?*", (route) =>
    route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    }),
  );
}

/** Makes getCurrentPosition fail with a given GeolocationPositionError code. */
async function failGeolocation(page: Page, code: 1 | 2 | 3) {
  await page.addInitScript((errorCode) => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) =>
      fail?.({
        code: errorCode,
        message: "mocked",
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
      } as GeolocationPositionError);
  }, code);
}

test("Use my location fills city, state and pincode, and the fields stay editable", async ({
  page,
}) => {
  await stubLookup(page, 200, {
    city: "Bengaluru",
    pincode: "560001",
    state: "Karnataka",
  });
  await openCheckout(page);
  const lookups: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/geo/reverse")) lookups.push(request.url());
  });

  await page.getByTestId("checkout-use-location").click();
  await expect(page.getByTestId("checkout-city")).toHaveValue("Bengaluru");
  await expect(page.getByTestId("checkout-pincode")).toHaveValue("560001");
  await expect(page.getByTestId("checkout-state")).toHaveValue("Karnataka");
  await expect(page.getByTestId("checkout-location-status")).toContainText(
    "filled in your city and pincode",
  );
  // Only rounded coordinates leave the browser.
  expect(lookups).toHaveLength(1);
  expect(new URL(lookups[0]!).searchParams.get("lat")).toBe("12.976");
  expect(new URL(lookups[0]!).searchParams.get("lon")).toBe("77.605");

  // Still editable by hand.
  await page.getByTestId("checkout-city").fill("Bangalore");
  await page.getByTestId("checkout-pincode").fill("560025");
  await expect(page.getByTestId("checkout-city")).toHaveValue("Bangalore");
  await expect(page.getByTestId("checkout-pincode")).toHaveValue("560025");
});

test("denied permission shows a message and leaves typed fields unchanged", async ({
  page,
}) => {
  await failGeolocation(page, 1);
  await stubLookup(page, 500, {});
  await openCheckout(page);
  await page.getByTestId("checkout-city").fill("Mysuru");
  await page.getByTestId("checkout-pincode").fill("570001");

  await page.getByTestId("checkout-use-location").click();
  await expect(page.getByTestId("checkout-location-status")).toContainText(
    "permission was denied",
  );
  await expect(page.getByTestId("checkout-city")).toHaveValue("Mysuru");
  await expect(page.getByTestId("checkout-pincode")).toHaveValue("570001");
});

test("a location timeout shows a message", async ({ page }) => {
  await failGeolocation(page, 3);
  await openCheckout(page);
  await page.getByTestId("checkout-use-location").click();
  await expect(page.getByTestId("checkout-location-status")).toContainText(
    "took too long",
  );
});

test("no postcode: the city is filled, the pincode stays empty and editable", async ({
  page,
}) => {
  await stubLookup(page, 200, {
    city: "Munnar",
    pincode: null,
    state: "Kerala",
  });
  await openCheckout(page);
  await page.getByTestId("checkout-use-location").click();

  await expect(page.getByTestId("checkout-city")).toHaveValue("Munnar");
  await expect(page.getByTestId("checkout-pincode")).toHaveValue("");
  await expect(page.getByTestId("checkout-pincode")).toBeFocused();
  await expect(page.getByTestId("checkout-location-status")).toContainText(
    "couldn't find your pincode",
  );
  await page.getByTestId("checkout-pincode").fill("685612");
  await expect(page.getByTestId("checkout-pincode")).toHaveValue("685612");
});

test("service unavailable: a message, and nothing is overwritten", async ({
  page,
}) => {
  await stubLookup(page, 503, {
    error: "unavailable",
    message:
      "The location service isn't available right now. Type your address instead.",
  });
  await openCheckout(page);
  await page.getByTestId("checkout-city").fill("Chennai");

  await page.getByTestId("checkout-use-location").click();
  await expect(page.getByTestId("checkout-location-status")).toContainText(
    "isn't available right now",
  );
  await expect(page.getByTestId("checkout-city")).toHaveValue("Chennai");
  await expect(page.getByTestId("checkout-pincode")).toHaveValue("");
});

test("the button is hidden when the browser has no geolocation; typing works", async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as { geolocation?: Geolocation }).geolocation;
  });
  await openCheckout(page);
  await expect(page.getByTestId("checkout-fullName")).toBeVisible();
  await expect(page.getByTestId("checkout-use-location")).toHaveCount(0);
  await page.getByTestId("checkout-city").fill("Pune");
  await page.getByTestId("checkout-pincode").fill("411001");
  await expect(page.getByTestId("checkout-city")).toHaveValue("Pune");
});

test("real lookup (OpenStreetMap Nominatim): the form is filled in under 3 seconds", async ({
  page,
}) => {
  await openCheckout(page);
  const started = Date.now();
  await page.getByTestId("checkout-use-location").click();
  await expect(page.getByTestId("checkout-city")).not.toHaveValue("", {
    timeout: 3_000,
  });
  const elapsedMs = Date.now() - started;
  test.info().annotations.push({
    type: "fill-ms",
    description: String(elapsedMs),
  });
  expect(elapsedMs).toBeLessThan(3_000);
  await expect(page.getByTestId("checkout-pincode")).toHaveValue(
    /^[1-9]\d{5}$/,
  );
  await expect(page.getByTestId("checkout-state")).toHaveValue("Karnataka");
});
