import { describe, expect, it } from "vitest";
import { parseBenchArgs, percentile } from "./bench-args";

const URL_A = "http://localhost:3000/products";

describe("parseBenchArgs", () => {
  it("uses the defaults: GET, 50 requests, concurrency 5, no threshold", () => {
    expect(parseBenchArgs([URL_A])).toEqual({
      urls: [URL_A],
      requests: 50,
      concurrency: 5,
      method: "GET",
    });
  });

  it("reads numbers, several URLs and the p95 threshold", () => {
    const options = parseBenchArgs([
      URL_A,
      "--requests",
      "20",
      "--concurrency",
      "2",
      "--p95",
      "600",
      "https://example.com/",
    ]);
    expect(options).toMatchObject({
      urls: [URL_A, "https://example.com/"],
      requests: 20,
      concurrency: 2,
      p95: 600,
    });
  });

  it("accepts --method and a JSON --body, normalising both", () => {
    const options = parseBenchArgs([
      URL_A,
      "--method",
      "post",
      "--body",
      ' { "email": "a@b.co", "password": "x" } ',
    ]);
    expect(options.method).toBe("POST");
    expect(options.body).toBe('{"email":"a@b.co","password":"x"}');
  });

  it.each([
    ["no URL", ["--p95", "500"], /at least one URL/],
    ["not a URL", ["localhost:3000"], /Not an http\(s\) URL|Not a URL/],
    ["ftp URL", ["ftp://example.com"], /Not an http\(s\) URL/],
    ["unknown option", [URL_A, "--fast"], /Unknown option --fast/],
    ["missing value", [URL_A, "--method"], /--method needs a value/],
    ["bad method", [URL_A, "--method", "TRACE"], /--method must be one of/],
    [
      "invalid JSON body",
      [URL_A, "--method", "POST", "--body", "{email:1}"],
      /valid JSON/,
    ],
    [
      "JSON scalar body",
      [URL_A, "--method", "POST", "--body", "42"],
      /object or array/,
    ],
    ["body with GET", [URL_A, "--body", "{}"], /--body needs --method POST/],
    ["zero requests", [URL_A, "--requests", "0"], /positive number/],
    ["negative threshold", [URL_A, "--p95", "-1"], /positive number/],
    [
      "non-numeric concurrency",
      [URL_A, "--concurrency", "lots"],
      /positive number/,
    ],
  ])("rejects %s", (_, argv, message) => {
    expect(() => parseBenchArgs(argv)).toThrow(message);
  });
});

describe("percentile (nearest rank)", () => {
  const sorted = Array.from({ length: 100 }, (_, i) => i + 1);

  it.each([
    [50, 50],
    [95, 95],
    [99, 99],
    [100, 100],
  ])("p%i of 1..100 is %i", (p, expected) => {
    expect(percentile(sorted, p)).toBe(expected);
  });

  it("handles tiny and empty lists", () => {
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 95)).toBeNaN();
  });
});
