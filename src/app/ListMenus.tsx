import * as ContextMenu from "@radix-ui/react-context-menu";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Columns3,
  Copy,
  EyeOff,
  Filter,
  FolderOpen,
  Globe,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  Rocket,
  RotateCcw,
  SquareTerminal,
  Tag,
} from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";
import { api } from "../core/api";
import {
  COLUMNS,
  DEFAULT_LAYOUT,
  moveColumn,
  toggleColumn,
  type ColumnKey,
  type ColumnLayout,
} from "../core/columns";
import { runSteps, stepsText } from "../core/filter";
import type { ProjectSummary } from "../core/types";
import { runInAtlas } from "./sessions";
import { useDisplayName, useKnownTags, useStore } from "./store";
import { toast } from "../theme-kit/ui/toast";

const NO_TAGS: string[] = [];

async function copy(text: string, what: string) {
  const { notify } = useStore.getState();
  try {
    await navigator.clipboard.writeText(text);
    notify(`Copied ${what}`);
  } catch {
    notify(`Could not copy the ${what}`, true);
  }
}

export function Item({
  icon,
  children,
  hint,
  onSelect,
  disabled,
}: {
  icon?: ReactNode;
  children: ReactNode;
  hint?: string;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <ContextMenu.Item className="menu-item" onSelect={onSelect} disabled={disabled}>
      <span className="menu-icon">{icon}</span>
      <span className="menu-label truncate">{children}</span>
      {hint && <span className="menu-hint truncate">{hint}</span>}
    </ContextMenu.Item>
  );
}

/**
 * Opens an element's context menu from the keyboard (Shift+F10 or the Menu key) below its start,
 * instead of relying on the browser to turn the key into a contextmenu event.
 */
export function menuKey(e: KeyboardEvent<HTMLElement>) {
  if (!(e.key === "ContextMenu" || (e.shiftKey && e.key === "F10"))) return;
  e.preventDefault();
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: r.left + 24,
      clientY: r.top + Math.min(r.height, 28),
    }),
  );
}

/** After "Set alias..." or "New tag...", that field keeps focus instead of the row the menu returns it to. */
function focusEditor(e: Event) {
  const editor = document.querySelector<HTMLInputElement>(".title-input, .project-row .tag-input");
  if (!editor) return;
  e.preventDefault();
  editor.focus();
  editor.select();
}

/** The right-click menu of one project row. */
export function RowMenu({ p, children }: { p: ProjectSummary; children: ReactNode }) {
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content
          className="popover menu actions-menu"
          collisionPadding={8}
          loop
          onCloseAutoFocus={focusEditor}
        >
          <RowMenuItems p={p} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

function RowMenuItems({ p }: { p: ProjectSummary }) {
  const act = useStore((s) => s.act);
  const select = useStore((s) => s.select);
  const togglePin = useStore((s) => s.togglePin);
  const setTags = useStore((s) => s.setTags);
  const editTags = useStore((s) => s.editTags);
  const editAlias = useStore((s) => s.editAlias);
  const setAlias = useStore((s) => s.setAlias);
  const name = useDisplayName(p);
  const setFilters = useStore((s) => s.setFilters);
  const filters = useStore((s) => s.filters);
  const pinned = useStore((s) => s.settings.pins.includes(p.id));
  const tags = useStore((s) => s.settings.tags[p.id] ?? NO_TAGS);
  const known = useKnownTags();

  const steps = runSteps(p.primaryCommands.find((g) => g.role === "run"));
  const run = steps.length > 0 ? stepsText(steps) : undefined;
  const build = p.builds.find((b) => b.primary && b.launchable);
  const buildName = build && (build.kind === "shortcut" ? build.name : build.name.replace(/\.exe$/i, ""));

  return (
    <>
      <ContextMenu.Label className="menu-title truncate">{name}</ContextMenu.Label>
      <Item icon={<ChevronRight size={14} />} onSelect={() => select(p.id)}>
        Open details
      </Item>
      {p.exists && (run || build) && <ContextMenu.Separator className="menu-sep" />}
      {p.exists && run && (
        <Item icon={<Play size={14} />} hint={run} onSelect={() => void runInAtlas(p.id, steps)}>
          Run
        </Item>
      )}
      {p.exists && build && (
        <Item
          icon={<Rocket size={14} />}
          hint={buildName}
          onSelect={() => void act(`Started ${build.name}`, () => api.launchBuild(p.id, build.path))}
        >
          Launch build
        </Item>
      )}
      {p.exists && (
        <>
          <ContextMenu.Separator className="menu-sep" />
          <Item
            icon={<FolderOpen size={14} />}
            onSelect={() => void act("", () => api.openProject(p.id, "folder"))}
          >
            Open folder
          </Item>
          <Item
            icon={<Code2 size={14} />}
            onSelect={() => void act("", () => api.openProject(p.id, "editor"))}
          >
            Open in VS Code
          </Item>
          <Item
            icon={<SquareTerminal size={14} />}
            onSelect={() => void act("", () => api.openProject(p.id, "terminal"))}
          >
            Open terminal
          </Item>
          {p.git.remoteUrl && (
            <Item icon={<Globe size={14} />} onSelect={() => void act("", () => api.openRemote(p.id))}>
              Open remote
            </Item>
          )}
        </>
      )}
      <ContextMenu.Separator className="menu-sep" />
      <Item icon={pinned ? <PinOff size={14} /> : <Pin size={14} />} onSelect={() => togglePin(p.id)}>
        {pinned ? "Unpin" : "Pin to the top"}
      </Item>
      <Item icon={<Pencil size={14} />} onSelect={() => editAlias(p.id)}>
        Set alias...
      </Item>
      {name !== p.name && (
        <Item icon={<RotateCcw size={14} />} hint={p.name} onSelect={() => setAlias(p.id, "", p.name)}>
          Use folder name
        </Item>
      )}
      <ContextMenu.Sub>
        <ContextMenu.SubTrigger className="menu-item">
          <span className="menu-icon">
            <Tag size={14} />
          </span>
          <span className="menu-label truncate">Tags</span>
          <span className="menu-hint truncate">{tags.length > 0 ? tags.length : ""}</span>
          <ChevronRight size={14} className="menu-sub-arrow" aria-hidden />
        </ContextMenu.SubTrigger>
        <ContextMenu.Portal>
          <ContextMenu.SubContent className="popover menu actions-menu" collisionPadding={8} loop>
            {known.map((t) => (
              <ContextMenu.CheckboxItem
                key={t}
                className="menu-item"
                checked={tags.includes(t)}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(on) => setTags(p.id, on ? [...tags, t] : tags.filter((x) => x !== t))}
              >
                <span className="menu-icon">
                  <ContextMenu.ItemIndicator>
                    <Check size={14} />
                  </ContextMenu.ItemIndicator>
                </span>
                <span className="menu-label truncate">{t}</span>
              </ContextMenu.CheckboxItem>
            ))}
            {known.length > 0 && <ContextMenu.Separator className="menu-sep" />}
            <Item icon={<Plus size={14} />} onSelect={() => editTags(p.id)}>
              New tag...
            </Item>
          </ContextMenu.SubContent>
        </ContextMenu.Portal>
      </ContextMenu.Sub>
      {tags.length > 0 && (
        <ContextMenu.Sub>
          <ContextMenu.SubTrigger className="menu-item">
            <span className="menu-icon">
              <Filter size={14} />
            </span>
            <span className="menu-label truncate">Filter by tag</span>
            <ChevronRight size={14} className="menu-sub-arrow" aria-hidden />
          </ContextMenu.SubTrigger>
          <ContextMenu.Portal>
            <ContextMenu.SubContent className="popover menu actions-menu" collisionPadding={8} loop>
              {tags.map((t) => (
                <Item
                  key={t}
                  onSelect={() =>
                    setFilters({
                      untagged: false,
                      tags: filters.tags.includes(t) ? filters.tags : [...filters.tags, t],
                    })
                  }
                >
                  {t}
                </Item>
              ))}
            </ContextMenu.SubContent>
          </ContextMenu.Portal>
        </ContextMenu.Sub>
      )}
      <ContextMenu.Separator className="menu-sep" />
      <Item icon={<Copy size={14} />} onSelect={() => void copy(p.path, "path")}>
        Copy path
      </Item>
    </>
  );
}

/** Show or hide each column; columns without room are marked. */
function ColumnChecks({
  layout,
  fitted,
  onChange,
  M,
}: {
  layout: ColumnLayout;
  fitted: ColumnKey[];
  onChange: (l: ColumnLayout) => void;
  M: typeof DropdownMenu | typeof ContextMenu;
}) {
  return (
    <>
      <M.Label className="menu-title truncate">Columns</M.Label>
      {layout.order.map((k) => {
        const shown = !layout.hidden.includes(k);
        return (
          <M.CheckboxItem
            key={k}
            className="menu-item"
            checked={shown}
            onSelect={(e) => e.preventDefault()}
            onCheckedChange={() => onChange(toggleColumn(layout, k))}
          >
            <span className="menu-icon">
              <M.ItemIndicator>
                <Check size={14} />
              </M.ItemIndicator>
            </span>
            <span className="menu-label truncate">{COLUMNS[k].label}</span>
            {shown && !fitted.includes(k) && <span className="menu-hint truncate">no room</span>}
          </M.CheckboxItem>
        );
      })}
      <M.Separator className="menu-sep" />
      <M.Item
        className="menu-item"
        disabled={JSON.stringify(layout) === JSON.stringify(DEFAULT_LAYOUT)}
        onSelect={() => {
          onChange(DEFAULT_LAYOUT);
          toast("Columns reset", "success", { undo: () => onChange(layout) });
        }}
      >
        <span className="menu-icon">
          <RotateCcw size={14} />
        </span>
        <span className="menu-label truncate">Reset columns</span>
      </M.Item>
    </>
  );
}

/** The Columns button in the filter row. */
export function ColumnsMenu({ fitted }: { fitted: ColumnKey[] }) {
  const layout = useStore((s) => s.columns);
  const setColumns = useStore((s) => s.setColumns);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className="btn ghost icon small"
        aria-label="Columns"
        data-tooltip="Show, hide or reset columns"
      >
        <Columns3 aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="popover menu actions-menu"
          align="end"
          sideOffset={4}
          collisionPadding={8}
          loop
        >
          <ColumnChecks layout={layout} fitted={fitted} onChange={setColumns} M={DropdownMenu} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** The right-click menu of the list header; `column` is the header cell clicked, if any. */
export function HeaderMenu({
  column,
  fitted,
  children,
}: {
  column: ColumnKey | null;
  fitted: ColumnKey[];
  children: ReactNode;
}) {
  const layout = useStore((s) => s.columns);
  const setColumns = useStore((s) => s.setColumns);
  const visible = layout.order.filter((k) => !layout.hidden.includes(k));
  const i = column ? visible.indexOf(column) : -1;
  return (
    <ContextMenu.Root>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <ContextMenu.Content className="popover menu actions-menu" collisionPadding={8} loop>
          {column && (
            <>
              <ContextMenu.Label className="menu-title truncate">{COLUMNS[column].label}</ContextMenu.Label>
              <Item
                icon={<ArrowLeft size={14} />}
                disabled={i <= 0}
                onSelect={() => setColumns(moveColumn(layout, column, -1))}
              >
                Move left
              </Item>
              <Item
                icon={<ArrowRight size={14} />}
                disabled={i < 0 || i >= visible.length - 1}
                onSelect={() => setColumns(moveColumn(layout, column, 1))}
              >
                Move right
              </Item>
              <Item icon={<EyeOff size={14} />} onSelect={() => setColumns(toggleColumn(layout, column))}>
                Hide column
              </Item>
              <ContextMenu.Separator className="menu-sep" />
            </>
          )}
          <ColumnChecks layout={layout} fitted={fitted} onChange={setColumns} M={ContextMenu} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}

/** Tag filter: several tags (all must match) or untagged. */
export function TagFilter({ counts }: { counts: [string, number][] }) {
  const filters = useStore((s) => s.filters);
  const setFilters = useStore((s) => s.setFilters);
  const set = filters.untagged || filters.tags.length > 0;
  const label = filters.untagged
    ? "Untagged"
    : filters.tags.length === 0
      ? "Any tag"
      : filters.tags.length <= 2
        ? filters.tags.join(", ")
        : `${filters.tags.length} tags`;
  const toggle = (t: string, on: boolean) =>
    setFilters({ untagged: false, tags: on ? [...filters.tags, t] : filters.tags.filter((x) => x !== t) });
  return (
    <DropdownMenu.Root>
      <span className={`combobox select filter ${set ? "set" : ""}`}>
        <DropdownMenu.Trigger className="input" aria-label={`Tags: ${label}`}>
          <span className="combobox-value">{label}</span>
        </DropdownMenu.Trigger>
        <ChevronDown className="combobox-icon" aria-hidden />
      </span>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="popover menu actions-menu"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          loop
        >
          <DropdownMenu.Label className="menu-title truncate">Projects with all of</DropdownMenu.Label>
          {counts.map(([t, n]) => (
            <DropdownMenu.CheckboxItem
              key={t}
              className="menu-item"
              checked={!filters.untagged && filters.tags.includes(t)}
              onSelect={(e) => e.preventDefault()}
              onCheckedChange={(on) => toggle(t, on)}
            >
              <span className="menu-icon">
                <DropdownMenu.ItemIndicator>
                  <Check size={14} />
                </DropdownMenu.ItemIndicator>
              </span>
              <span className="menu-label truncate">{t}</span>
              <span className="menu-hint truncate">{n}</span>
            </DropdownMenu.CheckboxItem>
          ))}
          <DropdownMenu.Separator className="menu-sep" />
          <DropdownMenu.CheckboxItem
            className="menu-item"
            checked={filters.untagged}
            onCheckedChange={(on) => setFilters({ untagged: on, tags: [] })}
          >
            <span className="menu-icon">
              <DropdownMenu.ItemIndicator>
                <Check size={14} />
              </DropdownMenu.ItemIndicator>
            </span>
            <span className="menu-label truncate">Untagged</span>
          </DropdownMenu.CheckboxItem>
          <DropdownMenu.Item
            className="menu-item"
            disabled={!set}
            onSelect={() => setFilters({ untagged: false, tags: [] })}
          >
            <span className="menu-icon" />
            <span className="menu-label truncate">Any tag</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
