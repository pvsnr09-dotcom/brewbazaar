import { describe, expect, it } from "vitest";
import { fieldErrors, loginSchema, signupSchema } from "./auth";

function errorsOf(
  schema: typeof signupSchema | typeof loginSchema,
  input: unknown,
) {
  const result = schema.safeParse(input);
  return result.success ? "VALID" : fieldErrors(result.error);
}

describe("signupSchema", () => {
  const valid = {
    email: "Tea.Lover@Example.COM ",
    password: "assam-ctc-2026",
    name: " Asha ",
  };

  it("accepts a valid sign-up and normalises the email and name", () => {
    const result = signupSchema.parse(valid);
    expect(result).toEqual({
      email: "tea.lover@example.com",
      password: "assam-ctc-2026",
      name: "Asha",
    });
  });

  it("drops fields it doesn't know (a client can't set its own role)", () => {
    const result = signupSchema.parse({ ...valid, role: "ADMIN", id: "x" });
    expect(Object.keys(result).sort()).toEqual(["email", "name", "password"]);
  });

  it("treats a blank name as no name", () => {
    expect(signupSchema.parse({ ...valid, name: "   " }).name).toBeUndefined();
  });

  it.each([
    ["bad email", { ...valid, email: "not-an-email" }, ["email"]],
    ["email without a domain", { ...valid, email: "asha@" }, ["email"]],
    [
      "short password (7 chars)",
      { ...valid, password: "1234567" },
      ["password"],
    ],
    [
      "whitespace-only password",
      { ...valid, password: "          " },
      ["password"],
    ],
    // 25 × "€" is 25 characters but 75 bytes: over bcrypt's 72-byte limit.
    [
      "password over 72 bytes",
      { ...valid, password: "€".repeat(25) },
      ["password"],
    ],
    ["name over 80 characters", { ...valid, name: "a".repeat(81) }, ["name"]],
    ["missing email", { password: valid.password }, ["email"]],
    ["missing password", { email: valid.email }, ["password"]],
    ["missing everything", {}, ["email", "password"]],
    ["email of the wrong type", { ...valid, email: 42 }, ["email"]],
  ])("rejects %s", (_, input, fields) => {
    const errors = errorsOf(signupSchema, input);
    expect(errors).not.toBe("VALID");
    expect(Object.keys(errors).sort()).toEqual([...fields].sort());
  });

  it("accepts a password of exactly 72 bytes", () => {
    expect(errorsOf(signupSchema, { ...valid, password: "a".repeat(72) })).toBe(
      "VALID",
    );
  });
});

describe("loginSchema", () => {
  it("accepts any non-empty password and normalises the email", () => {
    expect(loginSchema.parse({ email: " A@B.CO ", password: "x" })).toEqual({
      email: "a@b.co",
      password: "x",
    });
  });

  it.each([
    ["bad email", { email: "nope", password: "secret-123" }, ["email"]],
    ["empty password", { email: "a@b.co", password: "" }, ["password"]],
    ["missing password", { email: "a@b.co" }, ["password"]],
    ["missing email", { password: "secret-123" }, ["email"]],
  ])("rejects %s", (_, input, fields) => {
    const errors = errorsOf(loginSchema, input);
    expect(errors).not.toBe("VALID");
    expect(Object.keys(errors).sort()).toEqual(fields);
  });

  it("answers an over-long password like a wrong password (no separate hint)", () => {
    const errors = errorsOf(loginSchema, {
      email: "a@b.co",
      password: "x".repeat(73),
    });
    expect(errors).toEqual({ password: "Email or password is incorrect." });
  });
});
