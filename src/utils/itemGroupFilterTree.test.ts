import { describe, expect, it } from "vitest";
import {
  buildItemGroupFilterTree,
  UNCATEGORIZED_ITEM_GROUP_VALUE,
} from "./itemGroupFilterTree";

describe("buildItemGroupFilterTree", () => {
  it("hides empty groups, rolls up subcategory counts to parent, and counts uncategorized items", () => {
    const warehouseCategories = [
      {
        name: "Electrical Equipment",
        item_group_name: "Electrical Equipment",
        subcategories: [
          { name: "Lighting & Fixtures", item_group_name: "Lighting & Fixtures" },
          { name: "Switchgear", item_group_name: "Switchgear" },
        ],
      },
      {
        name: "Safety Equipment",
        item_group_name: "Safety Equipment",
        subcategories: [{ name: "PPE", item_group_name: "PPE" }],
      },
    ] as never;

    const erpItemGroups = [
      { name: "Fasteners", item_group_name: "Fasteners" },
      { name: "Empty Group", item_group_name: "Empty Group" },
    ] as never;

    const items = [
      { item_group: "Switchgear" },
      { item_group: "Switchgear" },
      { item_group: "Fasteners" },
      { item_group: "" },
      { item_group: null },
    ];

    const tree = buildItemGroupFilterTree(items, warehouseCategories, erpItemGroups);

    // Safety Equipment (and PPE) have 0 items -> hidden
    expect(tree.categories.map((c) => c.value)).toEqual(["Electrical Equipment"]);
    // Electrical Equipment rolls up Switchgear (2) and hides Lighting & Fixtures (0)
    expect(tree.categories[0].count).toBe(2);
    expect(tree.categories[0].subcategories).toEqual([
      { value: "Switchgear", label: "Switchgear", count: 2 },
    ]);

    // Other groups: Fasteners (1) shown, Empty Group (0) hidden
    expect(tree.otherGroups).toEqual([
      { value: "Fasteners", label: "Fasteners", count: 1 },
    ]);

    // Uncategorized count
    expect(tree.uncategorizedCount).toBe(2);
    expect(UNCATEGORIZED_ITEM_GROUP_VALUE).toBe("__UNCATEGORIZED__");
  });
});
