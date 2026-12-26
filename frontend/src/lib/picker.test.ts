import { describe, expect, it } from "vitest";
import { pickerResults, type PickerItem } from "./picker";

const host = (alias: string): PickerItem => ({ kind: "Hosts", alias, label: alias, detail: `root@${alias}` });
const tab = (alias: string, title: string): PickerItem => ({ kind: "Open tabs", alias, label: title, detail: alias, tab: title, tabKind: "shell" });
const items = [...Array.from({ length: 9 }, (_, i) => host(`web-${i}`)), host("db"), tab("db", "db · files")];

describe("pickerResults", () => {
  it("keeps the open tabs in view without a query", () => {
    const r = pickerResults(items, " ");
    expect(r.filter((i) => i.kind === "Hosts")).toHaveLength(6);
    expect(r.at(-1)?.label).toBe("db · files");
  });

  it("searches every host and tab, each kind together", () => {
    expect(pickerResults(items, "db").map((i) => i.label)).toEqual(["db", "db · files"]);
    expect(pickerResults(items, "web8").map((i) => i.label)).toEqual(["web-8"]);
    expect(pickerResults(items, "nope")).toEqual([]);
  });
});
