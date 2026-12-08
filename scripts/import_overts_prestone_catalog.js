/**
 * Completa Overts y Prestone desde datos/catalogo_overts_prestone.json
 * sin reemplazar productos que ya existen (solo INSERT de productos nuevos).
 * También agrega presentaciones faltantes del Excel a productos ya matcheados.
 *
 * Uso:
 *   node scripts/import_overts_prestone_catalog.js --dry-run
 *   node scripts/import_overts_prestone_catalog.js
 *   node scripts/import_overts_prestone_catalog.js --presentations-only
 */
require("dotenv").config({ path: ".env.local" });
const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");
const { randomUUID } = require("crypto");

const dryRun = process.argv.includes("--dry-run");
const presentationsOnly = process.argv.includes("--presentations-only");
const ROOT = path.join(__dirname, "..");
const CATALOG_PATH = path.join(ROOT, "datos", "catalogo_overts_prestone.json");
const PLACEHOLDER = "/imagen-no-encontrada.svg";

function norm(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/refrigerantes?/g, "refrig")
    .replace(/\brefrig\b/g, "refrigerante")
    .replace(/\bliquido\b/g, "liquido")
    .replace(/\bmescla\b/g, "mezcla")
    .replace(/\bm\/precisa\b/g, "mezcla precisa")
    .replace(/\bsinth?etic(?:h)?\b/g, "synthetic")
    .replace(/\bsintethic\b/g, "synthetic")
    .replace(/\bfull\s+synthetic\b/g, "synthetic")
    .replace(/\bcomprensoras\b/g, "compresoras")
    .replace(/\bcompresoroil\b/g, "compresor oil")
    .replace(/\bshampo\b/g, "shampoo")
    .replace(/\bmbw\b/g, "bmw")
    .replace(/\bhd\s*-?\s*/g, "hd ")
    .replace(/[^a-z0-9%/]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleCaseName(raw) {
  let t = String(raw || "")
    .trim()
    .replace(/\s+/g, " ");
  t = t
    .toLowerCase()
    .replace(/\b([a-záéíóúñü])/g, (m) => m.toUpperCase())
    .replace(/\b(Gl|Gln|Ml|Lt|Lbs|Atf|Api|Hd|Dot|Sae|Aw|Iso|Ep)\b/gi, (m) => m.toUpperCase())
    .replace(/(\d)\s*[wW]\s*(\d+)/g, (_, a, b) => `${a}W${b}`)
    .replace(/\bDot\s*(\d+(?:\.\d+)?)/gi, (_, n) => `DOT ${n}`)
    .replace(/\bHd\s*-?\s*(\d+)/gi, (_, n) => `HD-${n}`)
    .replace(/\bRefrig\b/gi, "Refrigerante")
    .replace(/\bMescla\b/gi, "Mezcla")
    .replace(/\bSinthetic\b/gi, "Synthetic")
    .replace(/\bSintethic\b/gi, "Synthetic")
    .replace(/\bComprensoras\b/gi, "Compresoras")
    .replace(/\bShampo\b/gi, "Shampoo");
  return t;
}

function extractViscosity(text) {
  const t = String(text || "");
  const multi = t.match(/(\d{1,2})\s*[wW]\s*(\d{2,3})/);
  if (multi) return `${multi[1]}W${multi[2]}`.toUpperCase();
  const mono = t.match(/\b(?:sae\s*)?(?:hd\s*-?\s*)?(\d{2,3})\b/i);
  if (mono && /hd|sae|monogrado|corona|caja/i.test(t)) return `SAE ${mono[1]}`;
  const dot = t.match(/\bdot\s*([345](?:\.\d+)?)/i);
  if (dot) return `DOT ${dot[1]}`;
  return "";
}

function cleanCategory(cat) {
  if (!cat) return null;
  return String(cat)
    .replace(/\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120) || null;
}

function suggestFamily(name, category) {
  const t = `${name} ${category || ""}`.toLowerCase();
  if (/filtro|filter/.test(t)) return "filtro";
  if (/grasa/.test(t)) return "lubricante";
  if (/silicona|shampoo|shampo|limpia|desengras|abrillant|brillo|ambientador|agua destilada/.test(t)) {
    return "limpieza";
  }
  if (/refriger|radiador|anticongel|freno|dot\s*[345]|atf|hidrolina|hidraul/.test(t)) return "fluido";
  if (/aceite|lubricante|gasolinero|diesel|petrolero|moto\s*4t|hd\s*-?\s*\d|gl-?[45]/.test(t)) {
    return "lubricante";
  }
  return "otro";
}

function pickPrice(row) {
  const precios = row.precios || {};
  if (typeof precios.distrital === "number" && Number.isFinite(precios.distrital)) {
    return Math.round(precios.distrital * 100) / 100;
  }
  if (precios.distrital && typeof precios.distrital === "object") {
    const tier =
      precios.distrital["1_a_2_cajas_o_baldes"] ??
      precios.distrital["3_a_6_cajas_o_baldes"] ??
      precios.distrital["7_o_mas_cajas_o_baldes"];
    if (tier != null && Number.isFinite(Number(tier))) return Math.round(Number(tier) * 100) / 100;
  }
  if (row.precio_unitario != null && Number.isFinite(Number(row.precio_unitario))) {
    return Math.round(Number(row.precio_unitario) * 100) / 100;
  }
  return null;
}

/** Clave comparable entre etiquetas (1 GL ≈ 1 GLN). */
function labelKey(label) {
  return norm(label)
    .replace(/\bgalones?\b/g, "gln")
    .replace(/\bgl\b/g, "gln")
    .replace(/\bonzas?\b/g, "oz")
    .replace(/\blibras?\b/g, "lbs")
    .replace(/\b120\s*ml\b/g, "4 oz")
    .replace(/\b240\s*ml\b/g, "8 oz")
    .replace(/\b360\s*ml\b/g, "12 oz")
    .replace(/\b4\s*oz\b/g, "4 oz")
    .replace(/\b8\s*oz\b/g, "8 oz")
    .replace(/\b12\s*oz\b/g, "12 oz");
}

/** Intenta etiqueta de tamaño usable en catálogo a partir del pack Excel. */
function presentationLabel(pack, productName) {
  const p = String(pack || "").trim();
  const name = String(productName || "");

  // DOT / frenos: el tamaño viene en el nombre (4/8/12 onzas)
  const onzas = name.match(/(\d+)\s*onzas?/i);
  if (onzas && /dot|freno/i.test(name)) {
    const n = Number(onzas[1]);
    if (n === 4) return "120 ml";
    if (n === 8) return "240 ml";
    if (n === 12) return "360 ml";
    return `${n} oz`;
  }
  if (/dot|freno/i.test(name) && /bidon|5\s*gal/i.test(p + " " + name)) {
    return "19 L";
  }

  if (!p) return "1 und";

  // "CAJA 6 X GL" sin cantidad → 1 GLN
  if (/\bx\s*gl\b/i.test(p) && !/\d+\s*\/\s*\d+|\d+(?:[.,]\d+)?\s*gl/i.test(p)) {
    return "1 GLN";
  }

  let m =
    p.match(/(\d+(?:[.,]\d+)?|\d+\/\d+)\s*(ml|lt|l|gln?|galones?|oz|onzas?|lbs?|g)\b/i) ||
    p.match(/x\s*(\d+(?:[.,]\d+)?|\d+\/\d+)\s*(ml|lt|l|gln?|galones?|oz|onzas?|lbs?|g)?/i);
  if (m) {
    const qty = m[1].replace(",", ".");
    let unit = (m[2] || "").toLowerCase();
    if (!unit) {
      if (/1\/4|1\/8/i.test(p)) unit = "GLN";
      else if (/gl\b/i.test(p)) unit = "GLN";
    }
    if (/^galon/.test(unit) || unit === "gl" || unit === "gln") unit = "GLN";
    if (unit === "lt" || unit === "l") unit = "L";
    if (/^onza/.test(unit) || unit === "oz") unit = "oz";
    if (/^lb/.test(unit)) unit = "LBS";
    if (unit === "ml") unit = "ml";
    if (unit === "g") unit = "g";
    return `${qty} ${unit}`.replace(/\s+/g, " ").trim();
  }

  if (/bidon|balde/i.test(p) && /5\s*gal/i.test(p)) return "5 GLN";
  if (/19\s*lt/i.test(p)) return "19 L";
  return p.slice(0, 80);
}

function parseQtyUnit(label) {
  const m = String(label).match(/^(\d+(?:\.\d+)?|\d+\/\d+)\s*(ml|L|GLN|oz|LBS|g)$/i);
  if (!m) return { quantity: null, unit: null };
  const qty = m[1].includes("/") ? null : Number(m[1]);
  return { quantity: Number.isFinite(qty) ? qty : null, unit: m[2] };
}

function slugify(brand, name) {
  const base = `${brand}-${name}`
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);
  return `cat-${base}`;
}

function displayName(brand, desc, category) {
  let name = titleCaseName(desc);
  // Siliconas de aroma: nombre corto → prefijo claro
  if (/silicona para tablero/i.test(category || "") && !/silicona/i.test(name)) {
    name = `Silicona para tablero ${name}`;
  }
  if (brand === "Prestone" && /refrig/i.test(desc)) {
    if (!/^refrigerante\b/i.test(name)) name = `Refrigerante ${name.replace(/^Refrigerante\s+/i, "")}`;
    name = name.replace(/\s+GLN\s*$/i, "").replace(/\s+Af\b/gi, "").replace(/\s+/g, " ").trim();
  }
  name = name.replace(/\s+\(\s*$/, "").replace(/\s+/g, " ").trim();
  return name.slice(0, 200);
}

/** Alias JSON normalizado → patrón sobre nombre existente normalizado. */
const ALIAS_RULES = [
  { brand: "Overts", from: /^liquido radiador/, to: /liquido de radiador|liquido radiador/ },
  { brand: "Overts", from: /^refrigerante al 33|^refrigerantes al 33/, to: /refrigerante 33|liquido refrigerante 33/ },
  { brand: "Overts", from: /^refrigerante al 50|^refrigerantes al 50/, to: /refrigerante 50|liquido refrigerante 50/ },
  { brand: "Overts", from: /^shampoo econom/, to: /shampoo para carros/ },
  { brand: "Overts", from: /^limpia parabrisas/, to: /limpia parabrisas/ },
  { brand: "Overts", from: /^aceite para compr/, to: /aceite compresor|compresor oil/ },
  { brand: "Overts", from: /^hidrolina atf|^atf/, to: /hidrolina|atf/ },
  { brand: "Overts", from: /^dot\s*3/, to: /frenos dot 3|dot 3/ },
  { brand: "Overts", from: /^dot\s*4/, to: /frenos dot 4|dot 4/ },
  { brand: "Overts", from: /^dot\s*5/, to: /frenos dot 5|dot 5/ },
  { brand: "Overts", from: /^hd\s*90/, to: /monogrado 90|90 gl-4/ },
  { brand: "Overts", from: /^hd\s*140/, to: /monogrado 140|140 gl-4/ },
  { brand: "Overts", from: /^hd\s*250/, to: /monogrado 250|250 gl-4/ },
  { brand: "Overts", from: /^hd\s*30$/, to: /hd-30|hd 30/ },
  { brand: "Overts", from: /^hd\s*40$/, to: /hd-40|hd 40/ },
  { brand: "Overts", from: /^hd\s*50$/, to: /hd-50|hd 50/ },
  { brand: "Overts", from: /^40\s*cd/, to: /sae 40 api cd|40 api cd/ },
  { brand: "Overts", from: /^50\s*cd/, to: /sae 50 api cd|50 api cd/ },
  { brand: "Overts", from: /grasa.*rodamiento/, to: /grasa para rodamiento|rodamiento/ },
  { brand: "Overts", from: /grasa.*ep\s*-?\s*2|multiproposito/, to: /multiproposito ep-?2|ep-?2 multiproposito|grasa multiproposito/ },
  { brand: "Overts", from: /grasa.*lithium.*h\s*-?\s*2.*azul/, to: /lithium h-?2 azul|lithium h 2 azul/ },
  { brand: "Overts", from: /grasa.*para chasis.*rojo|grasa para chasis h\s*-?\s*2 rojo/, to: /grasa para chasis rojo|chasis rojo/ },
  { brand: "Overts", from: /^hidraulico 68/, to: /hidraulico aw iso 68|aceite hidraulico/ },
  { brand: "Overts", from: /^silicona cristal/, to: /silicona cristal/ },
  { brand: "Overts", from: /^abrillantador/, to: /abrillantador/ },
  { brand: "Overts", from: /^agua destilada/, to: /agua destilada/ },
  { brand: "Overts", from: /^ambientador$/, to: /^ambientador$/ },
  { brand: "Overts", from: /^desengrasante de mano/, to: /desengrasante de mano/ },
  { brand: "Overts", from: /^desengrasante de motor/, to: /desengrasante de motor/ },
];

function findExisting(group, pool) {
  const key = norm(group.desc);
  const viscos = extractViscosity(group.desc);

  // 1) exact
  let hit = pool.find((p) => p.key === key);
  if (hit) return hit;

  // 2) alias rules
  for (const rule of ALIAS_RULES) {
    if (rule.brand !== group.brand) continue;
    if (rule.from.test(key)) {
      hit = pool.find((p) => rule.to.test(p.key));
      if (hit) return hit;
    }
  }

  // 3) oils / moto: same viscosity + family keywords
  if (viscos) {
    const isDiesel = /diesel|petrolero/.test(key);
    const isMoto = /moto\s*4t|4t/.test(key);
    const isGas = /gasolinero|gasolina/.test(key) || (!isDiesel && !isMoto && /\d+w\d+/.test(key));
    hit = pool.find((p) => {
      if (extractViscosity(p.name) !== viscos) return false;
      const pk = p.key;
      if (isMoto) return /moto|4t/.test(pk);
      if (isDiesel) return /diesel|petrolero/.test(pk);
      if (isGas) return /gasolina|motor gasolina|gasolinero/.test(pk) || (!/diesel|moto/.test(pk) && /aceite|motor/.test(pk));
      return true;
    });
    if (hit) return hit;
  }

  // 4) Prestone: color + % + línea (max/comand/mezcla/cor-guard) deben coincidir
  if (group.brand === "Prestone") {
    const color = (key.match(/\b(morado|verde|naranja|rojo|rosado|rosa|azul|celeste|violeta)\b/) || [])[1];
    const pct = (key.match(/(\d{2,3})\s*%/) || key.match(/\b(\d{2,3})\b/))?.[1];
    const hasMax = /\bmax\b/.test(key);
    const hasComand = /\bcomand\b/.test(key);
    const hasMezcla = /mezcla|precisa|m precisa/.test(key);
    const hasLowTox = /low\s*tox|lowtox/.test(key);
    const hasCorGuard = /cor-?guard/.test(key);
    const hasConcentrado = /concentrado/.test(key);
    const car = (key.match(/\b(honda|bmw|mbw|toyota|nissan|audi|vw|mercedes|ford|gm|chinos|europeos|americanos)\b/) || [])[1];
    hit = pool.find((p) => {
      if (!color) return false;
      if (color === "rosa" || color === "rosado") {
        if (!/rosa|rosado/.test(p.key)) return false;
      } else if (!p.key.includes(color)) return false;
      if (pct && !p.key.includes(String(pct))) return false;
      // Línea debe coincidir en ambos sentidos
      if (hasMax !== /\bmax\b/.test(p.key)) return false;
      if (hasComand !== /comand/.test(p.key)) return false;
      if (hasMezcla !== /mezcla|precisa/.test(p.key)) return false;
      if (hasLowTox !== /lowtox|low tox/.test(p.key)) return false;
      if (hasCorGuard !== /cor-?guard|cor guard/.test(p.key)) return false;
      if (hasConcentrado !== /concentrado/.test(p.key)) return false;
      if (car) {
        const c = car === "mbw" ? "bmw" : car;
        // Si el JSON menciona mercado/marca, el existente debe llevarlo (evita fusionar Max genérico con Max Chinos).
        if (!p.key.includes(c)) return false;
      }
      return Boolean(color && pct);
    });
    if (hit) return hit;
  }

  return null;
}

function groupCatalog(catalog) {
  const groups = new Map();
  for (const marca of catalog.marcas || []) {
    const brand = /prestone/i.test(marca.marca) ? "Prestone" : "Overts";
    for (const lista of marca.listas || []) {
      for (const row of lista.productos || []) {
        const desc = String(row.descripcion || "").trim();
        if (!desc) continue;
        // Overts: agrupar por descripción; Prestone: por descripción (+ código si aporta distinción ya cubierta por desc)
        let gkey = `${brand}|${norm(desc)}`;
        // Fusionar plural/singular y variantes Cor-Guard 50%
        gkey = gkey
          .replace(/\|refrigerantes /, "|refrigerante ")
          .replace(/refrigerante verde 50% cor-guard.*/, "refrigerante verde cor-guard 50")
          .replace(/refrigerante verde cor-guard 50%.*/, "refrigerante verde cor-guard 50");
        if (!groups.has(gkey)) {
          groups.set(gkey, {
            brand,
            desc,
            categoria: row.categoria || null,
            codigo: row.codigo || null,
            rows: [],
          });
        }
        const g = groups.get(gkey);
        if (!g.categoria && row.categoria) g.categoria = row.categoria;
        if (!g.codigo && row.codigo) g.codigo = row.codigo;
        g.rows.push(row);
      }
    }
  }
  return [...groups.values()];
}

function buildPresentations(group) {
  const seen = new Set();
  const presentations = [];
  for (const row of group.rows) {
    const label = presentationLabel(row.presentacion, group.desc);
    const key = labelKey(label);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const { quantity, unit } = parseQtyUnit(label);
    const price = pickPrice(row);
    presentations.push({
      id: randomUUID(),
      label,
      quantity,
      unit,
      package_type: /caja|balde|bidon|pote/i.test(String(row.presentacion || ""))
        ? String(row.presentacion).split(/\s+/)[0]
        : null,
      sku: row.codigo || null,
      price,
      stock: 0,
      stock_min: 0,
      image_url: null,
      is_active: true,
      sort_order: presentations.length,
    });
  }
  return presentations;
}

async function loadPresentationsMap(supabase, productIds) {
  const map = new Map();
  if (!productIds.length) return map;
  const chunk = 100;
  for (let i = 0; i < productIds.length; i += chunk) {
    const slice = productIds.slice(i, i + chunk);
    const { data, error } = await supabase
      .from("product_presentations")
      .select("id,product_id,label,stock,price,sort_order,is_active")
      .in("product_id", slice);
    if (error) throw error;
    for (const row of data || []) {
      const list = map.get(row.product_id) || [];
      list.push(row);
      map.set(row.product_id, list);
    }
  }
  return map;
}

async function syncMissingPresentations(supabase, productId, desired, existingRows) {
  const have = new Set((existingRows || []).map((row) => labelKey(row.label)));
  const missing = desired.filter((row) => !have.has(labelKey(row.label)));
  if (!missing.length) {
    return { added: 0, labels: [] };
  }

  const baseOrder = (existingRows || []).reduce(
    (max, row) => Math.max(max, Number(row.sort_order) || 0),
    -1
  );
  const rows = missing.map((item, index) => ({
    ...item,
    id: randomUUID(),
    product_id: productId,
    sort_order: baseOrder + 1 + index,
    updated_at: new Date().toISOString(),
  }));

  if (!dryRun) {
    const { error } = await supabase.from("product_presentations").insert(rows);
    if (error) throw error;

    const { data: all, error: readErr } = await supabase
      .from("product_presentations")
      .select("label,stock,is_active")
      .eq("product_id", productId);
    if (readErr) throw readErr;
    const active = (all || []).filter((row) => row.is_active !== false);
    const presentation = active.map((row) => row.label).filter(Boolean).join(" · ").slice(0, 200);
    const stock = active.reduce((sum, row) => sum + (Number(row.stock) || 0), 0);
    await supabase
      .from("products")
      .update({ presentation, stock, updated_at: new Date().toISOString() })
      .eq("id", productId);
  }

  return { added: missing.length, labels: missing.map((row) => row.label) };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Faltan variables de Supabase en .env.local");

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
  const supabase = createClient(url, key);

  const { data: existing, error: existingError } = await supabase
    .from("products")
    .select("id,name,brand,slug,presentation")
    .or("brand.ilike.Overts,brand.ilike.Prestone");
  if (existingError) throw existingError;

  const poolByBrand = { Overts: [], Prestone: [] };
  for (const p of existing || []) {
    const brand = /prestone/i.test(p.brand) ? "Prestone" : "Overts";
    poolByBrand[brand].push({ ...p, key: norm(p.name) });
  }

  const { data: sortRows } = await supabase
    .from("products")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1);
  let nextSort = (Number(sortRows?.[0]?.sort_order) || 0) + 1;

  const groups = groupCatalog(catalog);
  const toInsert = [];
  const matched = []; // { id, name, brand, groups: [] }

  for (const group of groups) {
    const hit = findExisting(group, poolByBrand[group.brand]);
    if (hit) {
      let entry = matched.find((m) => m.id === hit.id);
      if (!entry) {
        entry = { id: hit.id, name: hit.name, brand: group.brand, groups: [] };
        matched.push(entry);
      }
      entry.groups.push(group);
      continue;
    }
    const name = displayName(group.brand, group.desc, group.categoria);
    const nameHit = poolByBrand[group.brand].find((p) => p.key === norm(name));
    if (nameHit) {
      let entry = matched.find((m) => m.id === nameHit.id);
      if (!entry) {
        entry = { id: nameHit.id, name: nameHit.name, brand: group.brand, groups: [] };
        matched.push(entry);
      }
      entry.groups.push(group);
      continue;
    }

    if (presentationsOnly) continue;

    const presentations = buildPresentations(group);
    const primary = presentations[0] || null;
    const presentation = presentations.map((p) => p.label).join(" · ").slice(0, 200);
    const stock = presentations.reduce((sum, p) => sum + (Number(p.stock) || 0), 0);
    const short = cleanCategory(group.categoria) || (group.brand === "Prestone" ? "Refrigerantes Prestone" : null);
    const family = suggestFamily(name, group.categoria);
    const viscosity = extractViscosity(group.desc) || null;
    let id = slugify(group.brand, name);
    let n = 2;
    const usedIds = new Set([
      ...(existing || []).map((p) => p.id),
      ...toInsert.map((p) => p.product.id),
    ]);
    while (usedIds.has(id)) {
      id = `${slugify(group.brand, name).slice(0, 85)}-${n++}`;
    }

    const product = {
      id,
      name,
      slug: id,
      brand: group.brand,
      short_description: short,
      presentation: presentation || null,
      viscosity,
      type: null,
      description: `${name} (${group.brand}).${group.codigo ? ` Código ${group.codigo}.` : ""}`,
      stock,
      stock_min: 0,
      price: primary?.price ?? null,
      is_featured: false,
      is_active: true,
      category_id: "automovil",
      image_url: PLACEHOLDER,
      sort_order: nextSort++,
      family,
      attributes: {},
      commercial: {},
      updated_at: new Date().toISOString(),
    };

    toInsert.push({ product, presentations, source: group.desc });
    poolByBrand[group.brand].push({ id, name, brand: group.brand, key: norm(name) });
  }

  const productIds = [...new Set([...(existing || []).map((p) => p.id), ...toInsert.map((x) => x.product.id)])];
  const existingPres = await loadPresentationsMap(
    supabase,
    (existing || []).map((p) => p.id)
  );

  const presentationPlan = [];
  for (const entry of matched) {
    const desiredMap = new Map();
    for (const group of entry.groups) {
      for (const draft of buildPresentations(group)) {
        const key = labelKey(draft.label);
        if (!desiredMap.has(key)) desiredMap.set(key, draft);
      }
    }
    const desired = [...desiredMap.values()];
    const have = existingPres.get(entry.id) || [];
    const missing = desired.filter((row) => !have.some((h) => labelKey(h.label) === labelKey(row.label)));
    if (missing.length) {
      presentationPlan.push({
        id: entry.id,
        name: entry.name,
        brand: entry.brand,
        have: have.map((h) => h.label),
        add: missing.map((m) => m.label),
        desired,
      });
    }
  }

  console.log(
    JSON.stringify(
      {
        dryRun,
        presentationsOnly,
        catalogGroups: groups.length,
        existing: (existing || []).length,
        matchedProducts: matched.length,
        productsToInsert: presentationsOnly ? 0 : toInsert.length,
        productsNeedingPresentations: presentationPlan.length,
        presentationsToAdd: presentationPlan.reduce((sum, p) => sum + p.add.length, 0),
      },
      null,
      2
    )
  );

  if (dryRun) {
    if (!presentationsOnly && toInsert.length) {
      console.log(
        "INSERT productos:",
        toInsert.map((x) => ({
          brand: x.product.brand,
          name: x.product.name,
          presentations: x.presentations.map((p) => p.label),
        }))
      );
    }
    console.log(
      "ADD presentaciones:",
      presentationPlan.map((p) => ({
        brand: p.brand,
        name: p.name,
        have: p.have,
        add: p.add,
      }))
    );
    return;
  }

  let inserted = 0;
  if (!presentationsOnly) {
    for (const item of toInsert) {
      const { error: prodErr } = await supabase.from("products").insert(item.product);
      if (prodErr) {
        console.error("Error producto", item.product.id, prodErr.message);
        continue;
      }
      if (item.presentations.length) {
        const rows = item.presentations.map((p) => ({
          ...p,
          product_id: item.product.id,
          updated_at: new Date().toISOString(),
        }));
        const { error: presErr } = await supabase.from("product_presentations").insert(rows);
        if (presErr) {
          console.error("Error presentaciones", item.product.id, presErr.message);
        }
      }
      inserted += 1;
      console.log(`+ producto ${item.product.brand}: ${item.product.name}`);
    }
  }

  let presentationsAdded = 0;
  for (const plan of presentationPlan) {
    const have = existingPres.get(plan.id) || [];
    const result = await syncMissingPresentations(supabase, plan.id, plan.desired, have);
    if (result.added) {
      presentationsAdded += result.added;
      console.log(`+ presentaciones ${plan.brand} / ${plan.name}: ${result.labels.join(", ")}`);
    }
  }

  const { count: overts } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .ilike("brand", "Overts");
  const { count: prestone } = await supabase
    .from("products")
    .select("id", { count: "exact", head: true })
    .ilike("brand", "Prestone");

  console.log({
    insertedProducts: inserted,
    presentationsAdded,
    overtsNow: overts,
    prestoneNow: prestone,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
