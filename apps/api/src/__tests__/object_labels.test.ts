import { describe, expect, it } from "vitest";
import { isDeniedObjectLabel } from "../object_labels.js";

describe("isDeniedObjectLabel", () => {
  it("не пускает людей и мебель в auto object events", () => {
    expect(isDeniedObjectLabel("person")).toBe(true);
    expect(isDeniedObjectLabel("Person")).toBe(true);
    expect(isDeniedObjectLabel("dining table")).toBe(true);
    expect(isDeniedObjectLabel("tv")).toBe(true);
  });

  it("разрешает переносимые предметы", () => {
    expect(isDeniedObjectLabel("bottle")).toBe(false);
    expect(isDeniedObjectLabel("cup")).toBe(false);
    expect(isDeniedObjectLabel("cell phone")).toBe(false);
  });
});
