// Pure grouping, filtering, and stock-status helpers for the admin Warehouses view.
import { warehouses as defaultWarehouses } from "./demoData.js";
import { available, isWarehouseStock, material } from "./operations.js";
import { formatQty, materialMatchesQuery } from "./projectStockModel.js";

/** Classifies a single warehouse stock line as In stock or Out of stock. */
export function warehouseStockStatus(qty) {
  const num = Number(qty ?? 0);
  return Number.isFinite(num) && num > 0 ? "In stock" : "Out of stock";
}

function resolveMaterial(db, code) {
  return db?.materials?.find((m) => m.code === code) ?? material(code) ?? null;
}

/**
 * Groups `db.warehouses` with their warehouse-scoped `db.stocks` entries so each
 * warehouse appears once with its metadata, material lines, and summary metrics.
 */
export function buildWarehouseGroups(db) {
  const warehouses = db?.warehouses ?? defaultWarehouses;
  const stockRows = (db?.stocks ?? []).filter(isWarehouseStock);

  const grouped = new Map();
  const keyByName = new Map();

  for (const w of warehouses) {
    const displayRef = w.displayRef || (w.id != null ? `WAR-${String(w.id).padStart(2, "0")}` : "—");
    const name = w.name || displayRef || "Unnamed warehouse";
    const parsedCap = w.capacity != null && w.capacity !== "" ? Number(w.capacity) : null;
    const capacity = parsedCap != null && Number.isFinite(parsedCap) ? parsedCap : null;
    const key = w.id != null ? `id:${w.id}` : `name:${name}`;
    const entry = {
      key,
      id: w.id ?? null,
      displayRef,
      name,
      address: w.address ?? "",
      capacity,
      phone: w.phone ?? "",
      hasWarehouseRecord: true,
      items: [],
    };
    grouped.set(key, entry);
    if (entry.name) keyByName.set(entry.name, key);
  }

  for (const row of stockRows) {
    let key = row.warehouseId != null ? `id:${row.warehouseId}` : null;
    if (!key || !grouped.has(key)) {
      const byName = row.site ? keyByName.get(row.site) : null;
      if (byName) {
        key = byName;
      } else {
        key = row.warehouseId != null ? `id:${row.warehouseId}` : `name:${row.site ?? "unknown"}`;
        if (!grouped.has(key)) {
          grouped.set(key, {
            key,
            id: row.warehouseId ?? null,
            displayRef: row.warehouseId != null ? `WAR-${String(row.warehouseId).padStart(2, "0")}` : "—",
            name: row.site ?? `Warehouse #${row.warehouseId ?? ""}`.trim(),
            address: "",
            capacity: null,
            phone: "",
            hasWarehouseRecord: false,
            items: [],
          });
        }
      }
    }

    const group = grouped.get(key);
    const code = row.code != null ? String(row.code) : "—";
    const meta = resolveMaterial(db, code);
    const rawQty = available(row);
    const qty = Number.isFinite(rawQty) ? rawQty : 0;
    const status = warehouseStockStatus(qty);

    group.items.push({
      key: `${key}:${code}`,
      code,
      name: meta?.name || code,
      unit: meta?.unit ?? "",
      available: qty,
      status,
    });
  }

  const groups = Array.from(grouped.values()).map((group) => {
    // Out-of-stock items surface first so replenishment gaps are obvious, then alphabetical.
    const items = [...group.items].sort((a, b) => {
      const rankA = a.status === "Out of stock" ? 0 : 1;
      const rankB = b.status === "Out of stock" ? 0 : 1;
      return rankA - rankB || a.name.localeCompare(b.name);
    });
    const outOfStockCount = items.filter((i) => i.status === "Out of stock").length;
    const inStockCount = items.length - outOfStockCount;

    return {
      ...group,
      items,
      materialCount: items.length,
      inStockCount,
      outOfStockCount,
      hasStock: items.length > 0,
    };
  });

  const allItems = groups.flatMap((g) => g.items);
  const summary = {
    totalWarehouses: groups.length,
    stockedWarehouses: groups.filter((g) => g.hasStock).length,
    emptyWarehouses: groups.filter((g) => !g.hasStock).length,
    totalMaterialLines: allItems.length,
    outOfStockLines: allItems.filter((i) => i.status === "Out of stock").length,
    totalCapacity: groups.reduce((sum, g) => sum + (Number.isFinite(g.capacity) ? g.capacity : 0), 0),
  };

  return { groups, summary };
}

/** Filters and sorts grouped warehouses by search query, stock filter, and sort order. */
export function filterAndSortWarehouses(
  groups,
  { query = "", stockFilter = "All warehouses", sort = "Warehouse name (A–Z)" } = {},
) {
  const term = query.trim().toLowerCase();

  const filtered = groups
    .map((group) => {
      const warehouseText = [group.name, group.displayRef, group.address, group.phone]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      const warehouseMatches = !term || warehouseText.includes(term);
      const matchedMaterialCodes = term
        ? group.items.filter((item) => materialMatchesQuery(item, term)).map((item) => item.code)
        : [];
      const matchesSearch = warehouseMatches || matchedMaterialCodes.length > 0;

      let matchesFilter = true;
      if (stockFilter === "Has stock") {
        matchesFilter = group.hasStock;
      } else if (stockFilter === "Out of stock") {
        matchesFilter = group.outOfStockCount > 0;
      } else if (stockFilter === "Empty warehouses") {
        matchesFilter = !group.hasStock;
      }

      if (!matchesSearch || !matchesFilter) return null;
      return {
        ...group,
        matchedMaterialCodes,
        matchedByMaterialOnly: Boolean(term) && !warehouseMatches && matchedMaterialCodes.length > 0,
      };
    })
    .filter(Boolean);

  return [...filtered].sort((a, b) => {
    if (sort === "Most materials") {
      return b.materialCount - a.materialCount || a.name.localeCompare(b.name);
    }
    if (sort === "Highest capacity") {
      return (b.capacity ?? -1) - (a.capacity ?? -1) || a.name.localeCompare(b.name);
    }
    if (sort === "Out of stock first") {
      return b.outOfStockCount - a.outOfStockCount || b.materialCount - a.materialCount || a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });
}

export { formatQty };
