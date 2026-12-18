import { describe, expect, it } from "vitest";
import { aiMode, aiModelName } from "./config";

describe("aiMode", () => {
  it("uses the stub when AI_PROVIDER=stub, even with a key", () => {
    expect(
      aiMode({ AI_PROVIDER: "stub", ANTHROPIC_API_KEY: "k", AI_MODEL: "m" }),
    ).toBe("stub");
    expect(aiModelName({ AI_PROVIDER: "stub" })).toBe("stub");
  });

  it("uses Anthropic only when both the key and the model are set", () => {
    expect(aiMode({ ANTHROPIC_API_KEY: "k", AI_MODEL: "m" })).toBe("anthropic");
    expect(aiModelName({ ANTHROPIC_API_KEY: "k", AI_MODEL: " m " })).toBe("m");
    expect(aiMode({ ANTHROPIC_API_KEY: "k" })).toBe("off");
    expect(aiMode({ AI_MODEL: "m" })).toBe("off");
    expect(aiMode({ ANTHROPIC_API_KEY: " ", AI_MODEL: "m" })).toBe("off");
    expect(aiMode({})).toBe("off");
    expect(aiModelName({})).toBeNull();
  });

  it("can be switched off explicitly", () => {
    expect(
      aiMode({ AI_PROVIDER: "off", ANTHROPIC_API_KEY: "k", AI_MODEL: "m" }),
    ).toBe("off");
  });
});
