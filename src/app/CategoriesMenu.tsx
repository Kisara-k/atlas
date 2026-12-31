import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, Eye } from "lucide-react";
import { useMemo } from "react";
import { facets } from "../core/filter";
import type { ProjectSummary } from "../core/types";
import { useStore } from "./store";

/** The eye button at the end of the category bar: shows or hides whole categories in every view. */
export function CategoriesMenu({ projects }: { projects: ProjectSummary[] }) {
  const hidden = useStore((s) => s.hiddenCategories);
  const toggle = useStore((s) => s.toggleCategory);
  const categories = useMemo(() => facets(projects, {}).categories, [projects]);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="btn ghost icon small"
        aria-label="Show or hide categories"
        data-tooltip="Show or hide categories"
      >
        <Eye size={15} aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="popover menu actions-menu"
          align="end"
          sideOffset={4}
          collisionPadding={8}
          loop
        >
          <DropdownMenu.Label className="menu-title truncate">Categories</DropdownMenu.Label>
          {categories.map(([c, n]) => (
            <DropdownMenu.CheckboxItem
              key={c}
              className="menu-item"
              checked={!hidden.includes(c)}
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={() => toggle(c)}
            >
              <span className="menu-icon">
                <DropdownMenu.ItemIndicator>
                  <Check size={14} />
                </DropdownMenu.ItemIndicator>
              </span>
              <span className="menu-label truncate">{c}</span>
              <span className="menu-hint truncate">{n}</span>
            </DropdownMenu.CheckboxItem>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
