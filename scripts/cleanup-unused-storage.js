/**
 * Elimina del bucket `products` solo archivos que no están referenciados
 * en products, brands ni pages (y tampoco en seeds locales hardcodeados).
 *
 * Uso:
 *   node scripts/cleanup-unused-storage.js           # dry-run (solo reporta)
 *   node scripts/cleanup-unused-storage.js --apply   # borra de verdad
 */
require("dotenv").config({ path: ".env.local" });
const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

const APPLY = process.argv.includes("--apply");
const BUCKET = "products";
const PUBLIC_MARKER = `/storage/v1/object/public/${BUCKET}/`;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const key =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error("Faltan credenciales Supabase en .env.local");
  process.exit(1);
}

const sb = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function normalizeObjectPath(raw) {
  if (!raw || typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value) return null;

  let objectPath = null;
  const idx = value.indexOf(PUBLIC_MARKER);
  if (idx !== -1) {
    objectPath = decodeURIComponent(value.slice(idx + PUBLIC_MARKER.length));
  } else if (value.startsWith(`${BUCKET}/`)) {
    objectPath = value.slice(BUCKET.length + 1);
  } else if (/^prod_|^gallery\//i.test(value) || value.includes("/")) {
    // path relativo típico dentro del bucket
    objectPath = value.replace(/^\//, "");
  }

  if (!objectPath) return null;
  objectPath = objectPath.split("?")[0].split("#")[0];
  if (!objectPath || objectPath.endsWith("/")) return null;
  return objectPath;
}

function collectFromUnknown(value, into) {
  if (value == null) return;
  if (typeof value === "string") {
    const p = normalizeObjectPath(value);
    if (p) into.add(p);
    // Buscar URLs embebidas en JSON/texto
    const re = new RegExp(
      `${PUBLIC_MARKER.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^"'\\s)]+)`,
      "g"
    );
    let m;
    while ((m = re.exec(value))) {
      const embedded = normalizeObjectPath(PUBLIC_MARKER + m[1]);
      if (embedded) into.add(embedded);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectFromUnknown(item, into);
    return;
  }
  if (typeof value === "object") {
    for (const v of Object.values(value)) collectFromUnknown(v, into);
  }
}

async function fetchAllRows(table, columns) {
  const pageSize = 1000;
  let from = 0;
  const rows = [];
  for (;;) {
    const { data, error } = await sb
      .from(table)
      .select(columns)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

async function listAllStorageFiles(prefix = "") {
  const pageSize = 100;
  let offset = 0;
  const files = [];

  for (;;) {
    const { data, error } = await sb.storage.from(BUCKET).list(prefix, {
      limit: pageSize,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw new Error(`list ${prefix || "/"}: ${error.message}`);
    const batch = data || [];
    if (!batch.length) break;

    for (const item of batch) {
      const full = prefix ? `${prefix}/${item.name}` : item.name;
      // Carpetas: id null y sin metadata de archivo
      const isFolder = item.id == null && (!item.metadata || item.metadata === null);
      if (isFolder) {
        const nested = await listAllStorageFiles(full);
        files.push(...nested);
      } else {
        files.push({
          path: full,
          size: Number(item.metadata?.size || item.metadata?.contentLength || 0),
        });
      }
    }

    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return files;
}

function collectLocalSeedReferences() {
  const into = new Set();
  const roots = [
    path.join(process.cwd(), "lib"),
    path.join(process.cwd(), "public"),
    path.join(process.cwd(), "components"),
  ];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(ts|tsx|js|jsx|json|md|html)$/i.test(entry.name)) continue;
      try {
        collectFromUnknown(fs.readFileSync(full, "utf8"), into);
      } catch {
        // ignore unreadable
      }
    }
  };
  for (const root of roots) walk(root);
  return into;
}

async function main() {
  console.log(APPLY ? "MODO: APPLY (borra)" : "MODO: DRY-RUN (solo reporta)");
  console.log("Bucket:", BUCKET);

  const referenced = new Set();

  const products = await fetchAllRows(
    "products",
    "id,image_url,gallery_urls"
  );
  for (const row of products) {
    collectFromUnknown(row.image_url, referenced);
    collectFromUnknown(row.gallery_urls, referenced);
  }

  const presentations = await fetchAllRows(
    "product_presentations",
    "id,image_url"
  );
  for (const row of presentations) collectFromUnknown(row.image_url, referenced);

  const brands = await fetchAllRows("brands", "id,logo_url");
  for (const row of brands) collectFromUnknown(row.logo_url, referenced);

  const pages = await fetchAllRows("pages", "slug,content");
  for (const row of pages) collectFromUnknown(row.content, referenced);

  try {
    const productImages = await fetchAllRows("product_images", "*");
    for (const row of productImages) collectFromUnknown(row, referenced);
  } catch (err) {
    console.warn("product_images omitida:", err.message);
  }

  // Biblioteca admin: estas rutas son inventario intencional, aunque aún no
  // estén asignadas a un producto.
  try {
    const mediaAssets = await fetchAllRows(
      "media_assets",
      "storage_path,public_url"
    );
    for (const row of mediaAssets) {
      collectFromUnknown(row.storage_path, referenced);
      collectFromUnknown(row.public_url, referenced);
    }
    console.log("Media assets revisados:", mediaAssets.length);
  } catch (err) {
    console.warn("media_assets omitida:", err.message);
  }

  const localRefs = collectLocalSeedReferences();
  for (const p of localRefs) referenced.add(p);

  console.log("Productos revisados:", products.length);
  console.log("Presentaciones revisadas:", presentations.length);
  console.log("Marcas revisadas:", brands.length);
  console.log("Páginas revisadas:", pages.length);
  console.log("Referencias storage (DB + seeds):", referenced.size);

  const files = await listAllStorageFiles("");
  console.log("Archivos en storage:", files.length);

  const orphans = files.filter((f) => !referenced.has(f.path));
  const kept = files.length - orphans.length;
  const orphanBytes = orphans.reduce((sum, f) => sum + (f.size || 0), 0);

  console.log("En uso:", kept);
  console.log("Huérfanas:", orphans.length);
  console.log(
    "Espacio huérfano ~",
    `${(orphanBytes / (1024 * 1024)).toFixed(1)} MB`
  );

  if (!orphans.length) {
    console.log("Nada que eliminar.");
    return;
  }

  console.log("Ejemplos huérfanas:");
  for (const f of orphans.slice(0, 15)) {
    console.log(`  - ${f.path} (${Math.round((f.size || 0) / 1024)} KB)`);
  }
  if (orphans.length > 15) console.log(`  … y ${orphans.length - 15} más`);

  if (!APPLY) {
    console.log("\nDry-run OK. Para borrar: node scripts/cleanup-unused-storage.js --apply");
    return;
  }

  const paths = orphans.map((f) => f.path);
  const chunk = 50;
  let deleted = 0;
  for (let i = 0; i < paths.length; i += chunk) {
    const slice = paths.slice(i, i + chunk);
    const { data, error } = await sb.storage.from(BUCKET).remove(slice);
    if (error) {
      console.error("Error al borrar lote:", error.message);
      process.exit(1);
    }
    deleted += (data || []).length || slice.length;
    console.log(`Borradas ${Math.min(i + slice.length, paths.length)} / ${paths.length}`);
  }

  console.log("Listo. Eliminadas:", deleted);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
