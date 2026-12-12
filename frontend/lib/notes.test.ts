import { describe, expect, it } from "vitest";
import { noteFileName } from "./notes";

describe("noteFileName", () => {
  it("uses the file's own name for note files", () => {
    expect(noteFileName({ path: "companies/brakemont-realty.md" })).toBe("brakemont-realty.md");
    expect(noteFileName({ path: "glossary.md" })).toBe("glossary.md");
  });

  it("uses the company for notes the agent saved", () => {
    expect(noteFileName({ company: "Quillfern Labs" })).toBe("Quillfern Labs.md");
  });

  it("keeps the name safe to save on any computer", () => {
    expect(noteFileName({ company: "A&B / Sons: India" })).toBe("A-B-Sons-India.md");
    expect(noteFileName({ company: "../secret" })).toBe("secret.md");
    expect(noteFileName({ company: "" })).toBe("note.md");
  });
});
