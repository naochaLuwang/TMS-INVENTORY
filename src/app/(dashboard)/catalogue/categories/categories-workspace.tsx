"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { FolderTree, GitMerge, Pencil, Plus, Search } from "lucide-react";
import type { CatalogCategoryRow } from "@/modules/catalog/server";
import {
  mergeCategoryAction,
  upsertCategoryAction,
  type FormState,
} from "@/modules/catalog/actions";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
  textareaClass,
} from "@/components/shared/form";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";

const initialState: FormState = {};
const initialMergeState: { ok?: boolean; moved?: number; error?: string } = {};

type TreeNode = CatalogCategoryRow & { depth: number };

function buildCategoryTree(rows: CatalogCategoryRow[]): TreeNode[] {
  const byParent = new Map<string | null, CatalogCategoryRow[]>();
  const byId = new Set(rows.map((r) => r.id));
  for (const row of rows) {
    const parent = row.parentId && byId.has(row.parentId) ? row.parentId : null;
    const list = byParent.get(parent) ?? [];
    list.push(row);
    byParent.set(parent, list);
  }
  const result: TreeNode[] = [];
  const visited = new Set<string>();

  function visit(parentId: string | null, depth: number) {
    const children = byParent.get(parentId) ?? [];
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      result.push({ ...child, depth });
      visit(child.id, depth + 1);
    }
  }

  visit(null, 0);
  // Any orphans from unexpected cycles
  for (const row of rows) {
    if (!visited.has(row.id)) result.push({ ...row, depth: 0 });
  }
  return result;
}

export function CategoriesWorkspace({
  categories,
}: {
  categories: CatalogCategoryRow[];
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<CatalogCategoryRow | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [mergeOpen, setMergeOpen] = useState(false);

  const [saveState, saveAction, savePending] = useActionState(
    upsertCategoryAction,
    initialState,
  );
  const [mergeState, mergeAction, mergePending] = useActionState(
    mergeCategoryAction,
    initialMergeState,
  );

  useEffect(() => {
    if (saveState.ok) {
      router.refresh();
    }
  }, [saveState.ok, router]);

  useEffect(() => {
    if (mergeState.ok) {
      router.refresh();
    }
  }, [mergeState.ok, router]);

  const tree = useMemo(() => buildCategoryTree(categories), [categories]);
  const visibleTree = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return tree;
    return tree.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.slug ?? "").toLowerCase().includes(q) ||
        (c.parentName ?? "").toLowerCase().includes(q),
    );
  }, [search, tree]);

  function startCreate() {
    setEditing(null);
    setFormKey((k) => k + 1);
  }

  function startEdit(cat: CatalogCategoryRow) {
    setEditing(cat);
    setFormKey((k) => k + 1);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
      {/* Left: Category tree */}
      <Panel>
        <PanelHeader
          title="Category tree"
          description="Parent & sub-category hierarchy used in Catalogue, POS promos and store navigation."
          actions={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMergeOpen((v) => !v)}
                className={`${secondaryButtonClass} h-8 px-2.5 text-[12px]`}
              >
                <GitMerge className="mr-1.5 inline size-3.5" aria-hidden />
                Merge
              </button>
              <button
                type="button"
                onClick={startCreate}
                className={`${primaryButtonClass} h-8 px-2.5 text-[12px]`}
              >
                <Plus className="mr-1 inline size-3.5" aria-hidden />
                New category
              </button>
            </div>
          }
        />

        <div className="border-border border-t px-4 py-3 sm:px-5">
          <div className="relative">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
              aria-hidden
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search category name or slug…"
              className={`${inputClass} h-9 pl-8 text-[12.5px]`}
            />
          </div>
        </div>

        {mergeOpen ? (
          <form
            action={mergeAction}
            className="bg-muted/30 border-border space-y-3 border-t px-4 py-3.5 sm:px-5"
          >
            <p className="text-[12.5px] font-semibold">
              Merge duplicate categories
            </p>
            <p className="text-muted-foreground text-[11.5px]">
              Moves all products & sub-categories from the source category into
              the target category, then deletes the source.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <select name="sourceId" required className={selectClass}>
                <option value="">Source (will be deleted)…</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parentName ? `${c.parentName} → ` : ""}
                    {c.name} ({c.productCount})
                  </option>
                ))}
              </select>
              <select name="targetId" required className={selectClass}>
                <option value="">Target (keep)…</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.parentName ? `${c.parentName} → ` : ""}
                    {c.name} ({c.productCount})
                  </option>
                ))}
              </select>
            </div>
            {mergeState.error ? (
              <p className="text-danger text-[12px]">{mergeState.error}</p>
            ) : null}
            {mergeState.ok ? (
              <p className="text-success text-[12px]">
                Merged! Moved {mergeState.moved ?? 0} product(s).
              </p>
            ) : null}
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={mergePending}
                className={`${primaryButtonClass} h-8 px-3 text-[12px]`}
              >
                {mergePending ? "Merging…" : "Merge categories"}
              </button>
              <button
                type="button"
                onClick={() => setMergeOpen(false)}
                className={`${secondaryButtonClass} h-8 px-3 text-[12px]`}
              >
                Close
              </button>
            </div>
          </form>
        ) : null}

        {visibleTree.length === 0 ? (
          <p className="text-muted-foreground border-border border-t px-4 py-6 text-[12.5px] sm:px-5">
            No categories found. Create your first category on the right.
          </p>
        ) : (
          <ul className="border-border divide-border divide-y border-t">
            {visibleTree.map((cat) => (
              <li
                key={cat.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-5"
              >
                <div
                  className="min-w-0 flex-1"
                  style={{ paddingLeft: `${cat.depth * 20}px` }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    {cat.depth > 0 ? (
                      <span className="text-muted-foreground text-[12px]">
                        ↳
                      </span>
                    ) : (
                      <FolderTree
                        className="text-muted-foreground size-3.5 shrink-0"
                        aria-hidden
                      />
                    )}
                    <span className="text-[13px] font-medium">{cat.name}</span>
                    {!cat.isActive ? <StatusBadge status="inactive" /> : null}
                    {cat.presetDiscountPercent != null &&
                    cat.presetDiscountPercent > 0 ? (
                      <span className="bg-success-soft/60 text-success rounded px-1.5 py-0.5 text-[10.5px] font-medium">
                        {cat.presetDiscountPercent}% preset
                      </span>
                    ) : null}
                  </div>
                  <div className="text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px]">
                    <span>
                      {cat.productCount} product
                      {cat.productCount === 1 ? "" : "s"}
                    </span>
                    {cat.slug ? (
                      <span className="font-mono">· /{cat.slug}</span>
                    ) : null}
                    <span>· order {cat.sortOrder}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    href={`/catalogue?category=${encodeURIComponent(cat.name)}`}
                    className="text-muted-foreground hover:text-foreground text-[11.5px] underline-offset-2 hover:underline"
                  >
                    View items
                  </Link>
                  <button
                    type="button"
                    onClick={() => startEdit(cat)}
                    className={`${secondaryButtonClass} h-7 px-2 text-[11.5px]`}
                  >
                    <Pencil className="mr-1 inline size-3" aria-hidden />
                    Edit
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {/* Right: Create / Edit form */}
      <Panel className="h-fit">
        <PanelHeader
          title={editing ? `Edit: ${editing.name}` : "New category"}
          description={
            editing
              ? "Update name, parent category, URL slug or visibility."
              : "Create a top-level or nested sub-category."
          }
        />
        <form
          key={formKey}
          action={saveAction}
          className="border-border space-y-4 border-t px-4 py-4 sm:px-5"
        >
          {editing ? (
            <input type="hidden" name="id" value={editing.id} />
          ) : null}

          <Field label="Category name" htmlFor="cat-name">
            <input
              id="cat-name"
              name="name"
              required
              maxLength={80}
              defaultValue={editing?.name ?? ""}
              placeholder="e.g. Lipsticks"
              className={inputClass}
            />
          </Field>

          <Field
            label="Parent category (optional)"
            htmlFor="cat-parent"
            hint="Leave blank for a top-level category."
          >
            <select
              id="cat-parent"
              name="parentId"
              defaultValue={editing?.parentId ?? ""}
              className={selectClass}
            >
              <option value="">None (top-level)</option>
              {tree
                .filter((c) => c.id !== editing?.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {"— ".repeat(c.depth)}
                    {c.name}
                  </option>
                ))}
            </select>
          </Field>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label="Slug (optional)"
              htmlFor="cat-slug"
              hint="Auto-generated if blank."
            >
              <input
                id="cat-slug"
                name="slug"
                maxLength={100}
                defaultValue={editing?.slug ?? ""}
                placeholder="lipsticks"
                className={`${inputClass} font-mono text-[12.5px]`}
              />
            </Field>

            <Field label="Sort order" htmlFor="cat-sort">
              <input
                id="cat-sort"
                name="sortOrder"
                type="number"
                defaultValue={editing?.sortOrder ?? 0}
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Description (optional)" htmlFor="cat-desc">
            <textarea
              id="cat-desc"
              name="description"
              rows={2}
              maxLength={300}
              defaultValue={editing?.description ?? ""}
              placeholder="Shown in store/catalogue notes"
              className={textareaClass}
            />
          </Field>

          <label className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={editing?.isActive ?? true}
              className="border-border accent-accent size-4 rounded"
            />
            <span>Active</span>
          </label>

          <FormError error={saveState.error} />
          {saveState.ok ? (
            <p className="text-success text-[12px]" role="status">
              Category saved.
            </p>
          ) : null}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={savePending}
              className={primaryButtonClass}
            >
              {savePending
                ? "Saving…"
                : editing
                  ? "Save changes"
                  : "Create category"}
            </button>
            {editing ? (
              <button
                type="button"
                onClick={startCreate}
                className={secondaryButtonClass}
              >
                New
              </button>
            ) : null}
          </div>
        </form>
      </Panel>
    </div>
  );
}
