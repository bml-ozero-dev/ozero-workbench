import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { readFile, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { backup, DatabaseSync } from "node:sqlite";
import { ExternalLibrary } from "./external-library.mjs";
import { createCollectionRoute } from "./collections.mjs";
import { createResearchRoute } from "./research-workspace.mjs";
import { createAssistantRoute } from "./assistant-service.mjs";
import "./report-source-corrections.js";
import "./report-grade-corrections.js";

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.join(APP_DIR, "data", "ozero-workbench");
const DEFAULT_PAGE_PATH = path.join(APP_DIR, "index.html");
const DEFAULT_IMAGE_WORKBENCH_PATH = path.join(APP_DIR, "images.html");
const DEFAULT_VISUAL_STORYBOARD_PATH = path.join(APP_DIR, "visual-storyboard.html");
const DEFAULT_BUSINESS_SECTION_DEMO_PATH = path.join(APP_DIR, "business-section-demo.html");
const DEFAULT_BUSINESS_SECTION_VIEW_PATH = path.join(APP_DIR, "business-section-view.js");
const DEFAULT_BUSINESS_SECTION_BEHAVIOR_PATH = path.join(APP_DIR, "business-section-behavior.js");
const DEFAULT_BUSINESS_SECTION_COMPONENT_PATH = path.join(APP_DIR, "business-section-component.js");
const MAX_STATE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;
const REPORT_EXTENSIONS = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".jpg", ".jpeg", ".png"]);

class StaleStateError extends Error {}

const MIME_EXTENSIONS = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"],
  ["image/bmp", ".bmp"],
  ["image/avif", ".avif"],
  ["image/svg+xml", ".svg"],
]);

const EXTENSION_MIMES = new Map(
  [...MIME_EXTENSIONS.entries()].map(([mime, extension]) => [extension, mime]),
);

function ensureDirectory(directory) {
  mkdirSync(directory, { recursive: true });
}

export function resolveOfflineAssetPath(rootDirectory, relativePath) {
  const root = path.resolve(rootDirectory);
  const candidate = path.resolve(root, String(relativePath || ""));
  if (!relativePath || candidate === root || !candidate.startsWith(`${root}${path.sep}`)) return null;
  return candidate;
}

function offlineAssetContentType(fileName) {
  const extension = path.extname(fileName || "").toLowerCase();
  if ([".jpg", ".jpeg"].includes(extension)) return "image/jpeg";
  if (extension === ".png") return "image/png";
  if (extension === ".webp") return "image/webp";
  if (extension === ".psd") return "application/vnd.adobe.photoshop";
  if (extension === ".zip") return "application/zip";
  if (extension === ".pdf") return "application/pdf";
  return "application/octet-stream";
}

function utcNow() {
  return new Date().toISOString();
}

function safeExtension(originalName, mimeType) {
  const candidate = path.extname(originalName || "").toLowerCase();
  if ([...EXTENSION_MIMES.keys()].includes(candidate)) return candidate;
  return MIME_EXTENSIONS.get(mimeType) || ".bin";
}

function normalizedTestKey(value) {
  return String(value || "未命名项目")
    .trim()
    .toLowerCase()
    .replace(/[()（）]/g, "")
    .replace(/\s+/g, "");
}

function resultSignature(item) {
  const display = item?.display || {};
  return JSON.stringify([
    display.kind || "",
    display.value ?? null,
    display.min ?? null,
    display.max ?? null,
    display.unit || "",
    display.status || "",
    display.valueText || "",
  ]);
}

function objectRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function productKnowledgeOwner(productCode, variants = {}) {
  let current = String(productCode || "").trim();
  const seen = new Set();
  while (current && !seen.has(current) && variants?.[current]?.parentCode) {
    seen.add(current);
    current = String(variants[current].parentCode || "").trim();
  }
  return current || String(productCode || "").trim();
}

function uniqueText(values) {
  return [...new Set(values.map((value) => String(value || "").trim()).filter(Boolean))];
}

function productImagesFromPageState(state) {
  const items = Array.isArray(state?.ITEMS) ? state.ITEMS : [];
  const relations = objectRecord(state?.PRODUCT_IMAGE_RELATIONS);
  const imagesByProduct = new Map();
  const relatedAssets = new Set();
  const addImage = (productCode, image) => {
    const code = String(productCode || "").trim();
    if (!code) return;
    const images = imagesByProduct.get(code) || [];
    const duplicate = images.some((entry) => entry.familyKey === image.familyKey && entry.assetKey === image.assetKey);
    if (!duplicate) images.push(image);
    imagesByProduct.set(code, images);
  };

  for (const [familyKey, assets] of Object.entries(relations)) {
    for (const [assetKey, rawRelation] of Object.entries(objectRecord(assets))) {
      const relation = objectRecord(rawRelation);
      const directUrl = String(assetKey).startsWith("url:") ? String(assetKey).slice(4) : "";
      const assetId = String(assetKey).startsWith("asset:") ? String(assetKey).slice(6) : "";
      const matchingItems = items.filter((item) => (directUrl && String(item?.url || "") === directUrl) || (assetId && String(item?.assetId || "") === assetId));
      const url = directUrl || String(matchingItems.find((item) => item?.url)?.url || "");
      if (!url) continue;
      const productCodes = uniqueText(Array.isArray(relation.products) ? relation.products : []);
      for (const productCode of productCodes) {
        relatedAssets.add(`${productCode}\u0000${assetKey}`);
        relatedAssets.add(`${productCode}\u0000url:${url}`);
        addImage(productCode, {
          familyKey: String(familyKey),
          assetKey: String(assetKey),
          url,
          filename: String(matchingItems.find((item) => item?.filename)?.filename || ""),
          role: String(relation.role || matchingItems[0]?.type || "pending"),
          skus: uniqueText(Array.isArray(relation.skus?.[productCode]) ? relation.skus[productCode] : []),
          batches: uniqueText(matchingItems.map((item) => item?.batch)),
          listingIds: uniqueText(matchingItems.map((item) => item?.listingId)),
        });
      }
    }
  }

  for (const item of items) {
    const productCode = String(item?.spu || "").trim();
    const url = String(item?.url || "").trim();
    const assetKey = url ? `url:${url}` : `item:${String(item?.id || "")}`;
    if (!productCode || relatedAssets.has(`${productCode}\u0000${assetKey}`)) continue;
    addImage(productCode, {
      familyKey: "direct",
      assetKey,
      url,
      filename: String(item?.filename || ""),
      role: String(item?.type || "pending"),
      skus: uniqueText([item?.sku]),
      batches: uniqueText([item?.batch]),
      listingIds: uniqueText([item?.listingId]),
    });
  }

  for (const images of imagesByProduct.values()) {
    images.sort((left, right) => `${left.familyKey}\u0000${left.assetKey}`.localeCompare(`${right.familyKey}\u0000${right.assetKey}`));
  }
  return imagesByProduct;
}

export class WorkbenchStore {
  constructor(dataDirectory) {
    this.dataDirectory = path.resolve(dataDirectory);
    this.imagesDirectory = path.join(this.dataDirectory, "images");
    this.offlineAssetsDirectory = path.join(this.dataDirectory, "offline-assets");
    this.exportsDirectory = path.join(this.dataDirectory, "exports");
    this.databasePath = path.join(this.dataDirectory, "workbench.sqlite");

    ensureDirectory(this.dataDirectory);
    ensureDirectory(this.imagesDirectory);
    ensureDirectory(this.offlineAssetsDirectory);
    ensureDirectory(this.exportsDirectory);

    this.database = new DatabaseSync(this.databasePath);
    this.database.exec(`
      PRAGMA busy_timeout = 10000;
      PRAGMA journal_mode = DELETE;
      PRAGMA synchronous = FULL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS app_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS images (
        id TEXT PRIMARY KEY,
        stored_name TEXT NOT NULL UNIQUE,
        original_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS save_log (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        saved_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS catalog_meta (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        source_path TEXT NOT NULL,
        source_hash TEXT NOT NULL,
        imported_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS products (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        confidence TEXT NOT NULL DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        report_no TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL DEFAULT '',
        report_date TEXT NOT NULL DEFAULT '',
        institution TEXT NOT NULL DEFAULT '',
        source_path TEXT NOT NULL DEFAULT '',
        product_count INTEGER NOT NULL DEFAULT 0,
        review_required INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS product_reports (
        product_code TEXT NOT NULL REFERENCES products(code) ON DELETE CASCADE,
        report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
        confidence TEXT NOT NULL DEFAULT '',
        PRIMARY KEY (product_code, report_id)
      );
      CREATE TABLE IF NOT EXISTS test_items (
        item_key TEXT PRIMARY KEY,
        report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
        item_id TEXT NOT NULL,
        name TEXT NOT NULL,
        short_name TEXT NOT NULL DEFAULT '',
        sample TEXT NOT NULL DEFAULT '',
        standard_text TEXT NOT NULL DEFAULT '',
        display_json TEXT NOT NULL,
        explanation TEXT NOT NULL DEFAULT '',
        review_required INTEGER NOT NULL DEFAULT 0,
        review_reasons_json TEXT NOT NULL DEFAULT '[]'
      );
      CREATE TABLE IF NOT EXISTS test_variants (
        item_key TEXT NOT NULL REFERENCES test_items(item_key) ON DELETE CASCADE,
        variant_order INTEGER NOT NULL,
        sample TEXT NOT NULL DEFAULT '',
        standard_text TEXT NOT NULL DEFAULT '',
        display_json TEXT NOT NULL,
        PRIMARY KEY (item_key, variant_order)
      );
      CREATE TABLE IF NOT EXISTS test_groups (
        product_code TEXT NOT NULL REFERENCES products(code) ON DELETE CASCADE,
        group_key TEXT NOT NULL,
        name TEXT NOT NULL,
        classification TEXT NOT NULL,
        item_count INTEGER NOT NULL,
        ready_count INTEGER NOT NULL,
        review_count INTEGER NOT NULL,
        PRIMARY KEY (product_code, group_key)
      );
      CREATE TABLE IF NOT EXISTS test_group_sources (
        product_code TEXT NOT NULL,
        group_key TEXT NOT NULL,
        source_order INTEGER NOT NULL,
        item_key TEXT NOT NULL REFERENCES test_items(item_key) ON DELETE CASCADE,
        report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
        report_title TEXT NOT NULL DEFAULT '',
        report_no TEXT NOT NULL DEFAULT '',
        sample TEXT NOT NULL DEFAULT '',
        result_text TEXT NOT NULL DEFAULT '',
        result_signature TEXT NOT NULL DEFAULT '',
        review_required INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (product_code, group_key, source_order),
        FOREIGN KEY (product_code, group_key) REFERENCES test_groups(product_code, group_key) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS product_page_categories (
        category_key TEXT PRIMARY KEY,
        category_name TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS product_page_knowledge (
        product_code TEXT PRIMARY KEY,
        chinese_name TEXT NOT NULL DEFAULT '',
        parent_code TEXT NOT NULL DEFAULT '',
        parent_name TEXT NOT NULL DEFAULT '',
        category_key TEXT NOT NULL DEFAULT 'uncategorized',
        category_name TEXT NOT NULL DEFAULT '待归类',
        material TEXT NOT NULL DEFAULT '',
        test_summary TEXT NOT NULL DEFAULT '',
        selling_summary TEXT NOT NULL DEFAULT '',
        selling_points_json TEXT NOT NULL DEFAULT '[]',
        technical_research_json TEXT NOT NULL DEFAULT '{}',
        pre_research_json TEXT NOT NULL DEFAULT '{}',
        images_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );
    `);
    const knowledgeColumns = new Set(this.database.prepare("PRAGMA table_info(product_page_knowledge)").all().map((column) => column.name));
    if (!knowledgeColumns.has("parent_code")) this.database.exec("ALTER TABLE product_page_knowledge ADD COLUMN parent_code TEXT NOT NULL DEFAULT ''");
    if (!knowledgeColumns.has("parent_name")) this.database.exec("ALTER TABLE product_page_knowledge ADD COLUMN parent_name TEXT NOT NULL DEFAULT ''");
    const savedState = this.loadState();
    if (savedState.state) this.syncPageKnowledge(savedState.state, savedState.updatedAt || utcNow());
  }

  loadOfflineMaterials() {
    const manifestPath = path.join(this.offlineAssetsDirectory, "manifest.json");
    if (!existsSync(manifestPath)) return { version: 1, collections: [] };
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    return {
      version: Number(manifest?.version) || 1,
      collections: Array.isArray(manifest?.collections) ? manifest.collections : [],
    };
  }

  importCatalog(catalog, sourcePath = "") {
    if (!catalog || !Array.isArray(catalog.reports)) {
      throw new TypeError("检测资料必须包含报告清单");
    }
    catalog = { ...catalog, reports: globalThis.OzeroSourceCorrections.expandReports(catalog.reports).map(globalThis.OzeroGradeCorrections.review) };
    const sourceHash = createHash("sha256")
      .update(JSON.stringify(catalog.reports))
      .digest("hex");
    const current = this.database
      .prepare("SELECT source_hash FROM catalog_meta WHERE id = 1")
      .get();
    if (current?.source_hash === sourceHash) return this.catalogSummary();

    const reportStatement = this.database.prepare(`
      INSERT INTO reports (
        id, report_no, title, report_date, institution, source_path,
        product_count, review_required
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const productStatement = this.database.prepare(`
      INSERT INTO products (code, name, confidence) VALUES (?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET
        name = CASE WHEN excluded.name <> '' THEN excluded.name ELSE products.name END,
        confidence = CASE WHEN excluded.confidence <> '' THEN excluded.confidence ELSE products.confidence END
    `);
    const mappingStatement = this.database.prepare(`
      INSERT OR IGNORE INTO product_reports (product_code, report_id, confidence)
      VALUES (?, ?, ?)
    `);
    const itemStatement = this.database.prepare(`
      INSERT INTO test_items (
        item_key, report_id, item_id, name, short_name, sample, standard_text,
        display_json, explanation, review_required, review_reasons_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const variantStatement = this.database.prepare(`
      INSERT INTO test_variants (
        item_key, variant_order, sample, standard_text, display_json
      ) VALUES (?, ?, ?, ?, ?)
    `);
    const groupStatement = this.database.prepare(`
      INSERT INTO test_groups (
        product_code, group_key, name, classification,
        item_count, ready_count, review_count
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const sourceStatement = this.database.prepare(`
      INSERT INTO test_group_sources (
        product_code, group_key, source_order, item_key, report_id,
        report_title, report_no, sample, result_text, result_signature,
        review_required
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const groups = new Map();
    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database.exec(`
        DELETE FROM test_group_sources;
        DELETE FROM test_groups;
        DELETE FROM test_variants;
        DELETE FROM test_items;
        DELETE FROM product_reports;
        DELETE FROM reports;
        DELETE FROM products;
      `);

      for (const report of catalog.reports) {
        const reportId = String(report.id || report.reportNo || randomUUID());
        const products = Array.isArray(report.products) ? report.products : [];
        reportStatement.run(
          reportId,
          String(report.reportNo || ""),
          String(report.title || ""),
          String(report.date || ""),
          String(report.institution || ""),
          String(report.sourcePath || ""),
          products.length,
          report.reviewRequired ? 1 : 0,
        );

        const reportItems = Array.isArray(report.items) ? report.items : [];
        for (let itemIndex = 0; itemIndex < reportItems.length; itemIndex += 1) {
          const item = reportItems[itemIndex];
          const itemId = String(item.id || `item-${itemIndex + 1}`);
          const itemKey = `${reportId}::${itemId}`;
          itemStatement.run(
            itemKey,
            reportId,
            itemId,
            String(item.name || item.shortName || "未命名项目"),
            String(item.shortName || ""),
            String(item.sample || ""),
            String(item.standard || ""),
            JSON.stringify(item.display || {}),
            String(item.userMeaning || item.whatItTests || ""),
            item.reviewRequired ? 1 : 0,
            JSON.stringify(item.reviewReasons || []),
          );
          for (const [variantIndex, variant] of (item.variants || []).entries()) {
            variantStatement.run(
              itemKey,
              variantIndex,
              String(variant.sample || ""),
              String(variant.standard || ""),
              JSON.stringify(variant.display || {}),
            );
          }

          for (const product of products) {
            const code = String(product.code || product.masterSku || "").trim();
            if (!code) continue;
            const groupKey = normalizedTestKey(item.shortName || item.name);
            const bucketKey = `${code}\u0000${groupKey}`;
            if (!groups.has(bucketKey)) {
              groups.set(bucketKey, {
                code,
                groupKey,
                name: String(item.shortName || item.name || "未命名项目"),
                sources: [],
              });
            }
            groups.get(bucketKey).sources.push({
              itemKey,
              reportId,
              reportTitle: String(report.title || ""),
              reportNo: String(report.reportNo || ""),
              sample: String(item.sample || ""),
              resultText: String(item.display?.valueText || item.display?.status || ""),
              signature: resultSignature(item),
              reviewRequired: item.reviewRequired ? 1 : 0,
            });
          }
        }

        for (const product of products) {
          const code = String(product.code || product.masterSku || "").trim();
          if (!code) continue;
          productStatement.run(
            code,
            String(product.productName || product.name || code),
            String(product.confidence || ""),
          );
          mappingStatement.run(code, reportId, String(product.confidence || ""));
        }
      }

      for (const group of groups.values()) {
        const ready = group.sources.filter((source) => !source.reviewRequired);
        const reviewCount = group.sources.length - ready.length;
        const signatures = new Set(ready.map((source) => source.signature));
        const classification = ready.length === 0
          ? "review_only"
          : ready.length === 1
            ? "single"
            : signatures.size === 1
              ? "repeated_same"
              : "repeated_mixed";
        groupStatement.run(
          group.code,
          group.groupKey,
          group.name,
          classification,
          group.sources.length,
          ready.length,
          reviewCount,
        );
        group.sources.forEach((source, sourceIndex) => {
          sourceStatement.run(
            group.code,
            group.groupKey,
            sourceIndex,
            source.itemKey,
            source.reportId,
            source.reportTitle,
            source.reportNo,
            source.sample,
            source.resultText,
            source.signature,
            source.reviewRequired,
          );
        });
      }

      this.database.prepare(`
        INSERT INTO catalog_meta (id, source_path, source_hash, imported_at)
        VALUES (1, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          source_path = excluded.source_path,
          source_hash = excluded.source_hash,
          imported_at = excluded.imported_at
      `).run(String(sourcePath || ""), sourceHash, utcNow());
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
    return this.catalogSummary();
  }

  catalogSummary() {
    const count = (sql) => Number(this.database.prepare(sql).get().count);
    return {
      reports: count("SELECT COUNT(*) AS count FROM reports"),
      mappedReports: count("SELECT COUNT(*) AS count FROM reports WHERE product_count > 0"),
      unmappedReports: count("SELECT COUNT(*) AS count FROM reports WHERE product_count = 0"),
      products: count("SELECT COUNT(*) AS count FROM products"),
      productTestGroups: count("SELECT COUNT(*) AS count FROM test_groups"),
      repeatedSameGroups: count("SELECT COUNT(*) AS count FROM test_groups WHERE classification = 'repeated_same'"),
      repeatedMixedGroups: count("SELECT COUNT(*) AS count FROM test_groups WHERE classification = 'repeated_mixed'"),
      reviewOnlyGroups: count("SELECT COUNT(*) AS count FROM test_groups WHERE classification = 'review_only'"),
    };
  }

  loadProductTestGroups(productCode) {
    const groups = this.database.prepare(`
      SELECT group_key, name, classification, item_count, ready_count, review_count
      FROM test_groups WHERE product_code = ? ORDER BY name, group_key
    `).all(String(productCode));
    const sources = this.database.prepare(`
      SELECT report_id, report_title, report_no, sample, result_text, review_required
      FROM test_group_sources
      WHERE product_code = ? AND group_key = ?
      ORDER BY source_order
    `);
    return groups.map((group) => ({
      groupKey: group.group_key,
      name: group.name,
      classification: group.classification,
      itemCount: Number(group.item_count),
      readyCount: Number(group.ready_count),
      reviewCount: Number(group.review_count),
      sources: sources.all(String(productCode), group.group_key).map((source) => ({
        reportId: source.report_id,
        reportTitle: source.report_title,
        reportNo: source.report_no,
        sample: source.sample,
        resultText: source.result_text,
        reviewRequired: Boolean(source.review_required),
      })),
    }));
  }

  loadState() {
    const row = this.database
      .prepare("SELECT payload, updated_at FROM app_state WHERE id = 1")
      .get();
    if (!row) return { state: null, updatedAt: null };
    return { state: JSON.parse(row.payload), updatedAt: row.updated_at };
  }

  syncPageKnowledge(state, updatedAt = utcNow()) {
    const source = objectRecord(state);
    const names = objectRecord(source.NAMES);
    const variants = objectRecord(source.PRODUCT_VARIANTS);
    const categoryNames = { uncategorized: "待归类", ...objectRecord(source.CATNAME) };
    const assignments = objectRecord(source.PRODCAT);
    const confirmations = objectRecord(source.PRODUCT_CATEGORY_CONFIRMATIONS);
    const materials = objectRecord(source.PRODMAT);
    const tests = objectRecord(source.PTEST);
    const selling = objectRecord(source.PSELL);
    const sellingPoints = objectRecord(source.PRODUCT_SELLING_POINTS);
    const technicalResearch = objectRecord(source.PRODUCT_TECH_RESEARCH);
    const preResearch = objectRecord(source.PRODUCT_PRE_RESEARCH);
    const imagesByProduct = productImagesFromPageState(source);
    const catalogProducts = this.database.prepare("SELECT code, name FROM products").all();
    const catalogNames = Object.fromEntries(catalogProducts.map((row) => [String(row.code), String(row.name || "")]));
    const productCodes = new Set([
      ...Object.keys(catalogNames),
      ...Object.keys(names),
      ...Object.keys(variants),
      ...Object.keys(assignments),
      ...Object.keys(confirmations),
      ...Object.keys(materials),
      ...Object.keys(tests),
      ...Object.keys(selling),
      ...Object.keys(sellingPoints),
      ...Object.keys(technicalResearch),
      ...Object.keys(preResearch),
      ...imagesByProduct.keys(),
    ]);
    const categoryStatement = this.database.prepare(`
      INSERT INTO product_page_categories (category_key, category_name, updated_at)
      VALUES (?, ?, ?)
    `);
    const productStatement = this.database.prepare(`
      INSERT INTO product_page_knowledge (
        product_code, chinese_name, parent_code, parent_name, category_key, category_name, material,
        test_summary, selling_summary, selling_points_json,
        technical_research_json, pre_research_json, images_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.database.exec("DELETE FROM product_page_categories; DELETE FROM product_page_knowledge;");
    for (const [categoryKey, categoryName] of Object.entries(categoryNames)) {
      categoryStatement.run(String(categoryKey), String(categoryName || ""), updatedAt);
    }
    for (const productCode of [...productCodes].sort()) {
      const ownerCode = productKnowledgeOwner(productCode, variants);
      const parentCode = ownerCode === productCode ? "" : ownerCode;
      const assignedCategory = String(assignments[ownerCode] || "uncategorized");
      const confirmedCategory = String(confirmations[ownerCode] || "");
      const categoryKey = assignedCategory !== "uncategorized"
        && confirmedCategory === assignedCategory
        && categoryNames[assignedCategory]
        ? assignedCategory
        : "uncategorized";
      productStatement.run(
        productCode,
        String(names[productCode] || catalogNames[productCode] || ""),
        parentCode,
        parentCode ? String(names[parentCode] || catalogNames[parentCode] || "") : "",
        categoryKey,
        String(categoryNames[categoryKey] || "待归类"),
        String(materials[ownerCode] || ""),
        String(tests[ownerCode] || ""),
        String(selling[ownerCode] || ""),
        JSON.stringify(sellingPoints[ownerCode] ?? []),
        JSON.stringify(technicalResearch[ownerCode] ?? {}),
        JSON.stringify(preResearch[ownerCode] ?? {}),
        JSON.stringify(imagesByProduct.get(productCode) || []),
        updatedAt,
      );
    }
  }

  loadProductKnowledge(productCode) {
    const row = this.database.prepare(`
      SELECT product_code, chinese_name, category_key, category_name, material,
             parent_code, parent_name,
             test_summary, selling_summary, selling_points_json,
             technical_research_json, pre_research_json, images_json, updated_at
      FROM product_page_knowledge WHERE product_code = ?
    `).get(String(productCode || "").trim());
    if (!row) return null;
    return {
      code: row.product_code,
      chineseName: row.chinese_name,
      parentProduct: row.parent_code ? { code: row.parent_code, name: row.parent_name } : null,
      category: { key: row.category_key, name: row.category_name },
      material: row.material,
      testSummary: row.test_summary,
      sellingSummary: row.selling_summary,
      sellingPoints: JSON.parse(row.selling_points_json),
      technicalResearch: JSON.parse(row.technical_research_json),
      preResearch: JSON.parse(row.pre_research_json),
      images: JSON.parse(row.images_json),
      updatedAt: row.updated_at,
    };
  }

  saveState(state, expectedUpdatedAt = "", recordCommit = null) {
    if (!state || typeof state !== "object" || Array.isArray(state)) {
      throw new TypeError("资料状态必须是对象");
    }
    const current = this.loadState();
    if (current.updatedAt && expectedUpdatedAt !== current.updatedAt) {
      throw new StaleStateError("资料已在另一个页面更新，请刷新后继续");
    }
    const currentState = current.state;
    // Older open pages may submit a task map that predates a handbook import.
    // A missing imported record is not an intentional deletion.
    if (Object.hasOwn(state, "PRODUCT_TASKS")) {
      for (const [code, task] of Object.entries(currentState?.PRODUCT_TASKS || {})) {
        if (task?.manualCatalog && !state.PRODUCT_TASKS?.[code]?.manualCatalog) {
          throw new StaleStateError("页面尚未加载新导入的产品资料，请刷新后继续");
        }
      }
    }
    const nextState = { ...(currentState || {}), ...state };
    if (Number(currentState?.version || 0) > Number(nextState.version || 0)) {
      nextState.version = currentState.version;
    }
    const payload = JSON.stringify(nextState);
    if (Buffer.byteLength(payload, "utf8") > MAX_STATE_BYTES) {
      throw new RangeError("资料状态超过保存上限");
    }
    const currentTime = Date.parse(current.updatedAt || "");
    const now = Date.now();
    const updatedAt = new Date(Number.isFinite(currentTime) && now <= currentTime ? currentTime + 1 : now).toISOString();
    this.database.exec("BEGIN IMMEDIATE");
    try {
      this.database
        .prepare(`
          INSERT INTO app_state (id, payload, updated_at)
          VALUES (1, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            payload = excluded.payload,
            updated_at = excluded.updated_at
        `)
        .run(payload, updatedAt);
      this.syncPageKnowledge(nextState, updatedAt);
      this.database.prepare("INSERT INTO save_log (saved_at) VALUES (?)").run(updatedAt);
      if (recordCommit) recordCommit();
      this.database.exec("COMMIT");
    } catch (error) {
      this.database.exec("ROLLBACK");
      throw error;
    }
    return { updatedAt };
  }

  saveImage(originalName, mimeType, data) {
    if (!Buffer.isBuffer(data) || data.length === 0) {
      throw new TypeError("图片内容为空");
    }
    if (!String(mimeType).startsWith("image/")) {
      throw new TypeError("只允许保存图片");
    }
    if (data.length > MAX_IMAGE_BYTES) {
      throw new RangeError("图片超过 25MB 上限");
    }

    const id = createHash("sha256").update(data).digest("hex");
    const storedName = `${id}${safeExtension(originalName, mimeType)}`;
    const target = path.join(this.imagesDirectory, storedName);
    if (!existsSync(target)) writeFileSync(target, data, { flag: "wx" });

    this.database
      .prepare(`
        INSERT INTO images (id, stored_name, original_name, mime_type, size, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          original_name = excluded.original_name,
          mime_type = excluded.mime_type,
          size = excluded.size
      `)
      .run(id, storedName, path.basename(originalName || storedName), mimeType, data.length, utcNow());

    return {
      id,
      storedName,
      url: `/data/images/${storedName}`,
      bytes: data.length,
    };
  }

  imageCount() {
    return Number(this.database.prepare("SELECT COUNT(*) AS count FROM images").get().count);
  }

  close() {
    this.database.close();
  }
}

function crc32Table() {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
}

const CRC32_TABLE = crc32Table();

function updateCrc32(current, buffer) {
  let value = current;
  for (const byte of buffer) value = CRC32_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return value >>> 0;
}

function crc32(buffer) {
  return (updateCrc32(0xffffffff, buffer) ^ 0xffffffff) >>> 0;
}

function zipTimestamp(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  return {
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
  };
}

function normalizeZipName(name) {
  const normalized = String(name).replaceAll("\\", "/").replace(/^\/+/, "");
  if (!normalized || normalized.split("/").includes("..")) throw new Error("ZIP 路径无效");
  return normalized;
}

function localHeader(name, size, checksum, offsetFlags = 0x0800) {
  const nameBuffer = Buffer.from(name, "utf8");
  const stamp = zipTimestamp();
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(offsetFlags, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(stamp.time, 10);
  header.writeUInt16LE(stamp.date, 12);
  header.writeUInt32LE(checksum >>> 0, 14);
  header.writeUInt32LE(size, 18);
  header.writeUInt32LE(size, 22);
  header.writeUInt16LE(nameBuffer.length, 26);
  return Buffer.concat([header, nameBuffer]);
}

function centralHeader(name, size, checksum, offset, flags = 0x0800) {
  const nameBuffer = Buffer.from(name, "utf8");
  const stamp = zipTimestamp();
  const header = Buffer.alloc(46);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(20, 6);
  header.writeUInt16LE(flags, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(stamp.time, 12);
  header.writeUInt16LE(stamp.date, 14);
  header.writeUInt32LE(checksum >>> 0, 16);
  header.writeUInt32LE(size, 20);
  header.writeUInt32LE(size, 24);
  header.writeUInt16LE(nameBuffer.length, 28);
  header.writeUInt32LE(offset, 42);
  return Buffer.concat([header, nameBuffer]);
}

function endOfCentralDirectory(count, centralSize, centralOffset) {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralOffset, 16);
  return end;
}

export function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = normalizeZipName(entry.name);
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data);
    const checksum = crc32(data);
    const header = localHeader(name, data.length, checksum);
    localParts.push(header, data);
    centralParts.push(centralHeader(name, data.length, checksum, offset));
    offset += header.length + data.length;
  }
  const central = Buffer.concat(centralParts);
  return Buffer.concat([
    ...localParts,
    central,
    endOfCentralDirectory(entries.length, central.length, offset),
  ]);
}

export function listZipEntryNames(zipBuffer) {
  let endOffset = -1;
  for (let index = zipBuffer.length - 22; index >= 0; index -= 1) {
    if (zipBuffer.readUInt32LE(index) === 0x06054b50) {
      endOffset = index;
      break;
    }
  }
  if (endOffset < 0) throw new Error("不是有效的 ZIP 文件");
  const count = zipBuffer.readUInt16LE(endOffset + 10);
  let cursor = zipBuffer.readUInt32LE(endOffset + 16);
  const names = [];
  for (let index = 0; index < count; index += 1) {
    if (zipBuffer.readUInt32LE(cursor) !== 0x02014b50) throw new Error("ZIP 目录损坏");
    const nameLength = zipBuffer.readUInt16LE(cursor + 28);
    const extraLength = zipBuffer.readUInt16LE(cursor + 30);
    const commentLength = zipBuffer.readUInt16LE(cursor + 32);
    names.push(zipBuffer.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8"));
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

export function buildReportHtml(template, state) {
  const portableJson = JSON.stringify(state)
    .replaceAll("/data/images/", "images/")
    .replaceAll("</script", "<\\/script");
  const injection = `<script>window.__OZERO_EXPORT_STATE__=${portableJson};window.__OZERO_READ_ONLY__=true;</script>`;
  if (!template.includes("<script>")) throw new Error("页面缺少脚本入口");
  return template.replace("<script>", `${injection}\n<script>`);
}

async function writeResponseChunk(response, chunk) {
  if (response.write(chunk)) return;
  await new Promise((resolve, reject) => {
    const cleanup = () => {
      response.off("drain", onDrain);
      response.off("error", onError);
      response.off("close", onClose);
    };
    const onDrain = () => { cleanup(); resolve(); };
    const onError = error => { cleanup(); reject(error); };
    const onClose = () => { cleanup(); reject(new Error("报告下载连接已关闭")); };
    response.once("drain", onDrain);
    response.once("error", onError);
    response.once("close", onClose);
  });
}

async function streamZip(response, entries) {
  const central = [];
  let offset = 0;
  for (const source of entries) {
    const name = normalizeZipName(source.name);
    const startOffset = offset;
    const header = localHeader(name, 0, 0, 0x0808);
    await writeResponseChunk(response, header);
    offset += header.length;

    let checksumState = 0xffffffff;
    let size = 0;
    const chunks = source.data
      ? [Buffer.isBuffer(source.data) ? source.data : Buffer.from(source.data)]
      : createReadStream(source.filePath);

    for await (const chunk of chunks) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      checksumState = updateCrc32(checksumState, buffer);
      size += buffer.length;
      if (size > 0xffffffff) throw new RangeError("单个文件超过 ZIP32 上限");
      await writeResponseChunk(response, buffer);
      offset += buffer.length;
    }

    const checksum = (checksumState ^ 0xffffffff) >>> 0;
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(checksum, 4);
    descriptor.writeUInt32LE(size, 8);
    descriptor.writeUInt32LE(size, 12);
    await writeResponseChunk(response, descriptor);
    offset += descriptor.length;
    central.push(centralHeader(name, size, checksum, startOffset, 0x0808));
  }

  const centralOffset = offset;
  const centralBuffer = Buffer.concat(central);
  await writeResponseChunk(response, centralBuffer);
  await writeResponseChunk(
    response,
    endOfCentralDirectory(entries.length, centralBuffer.length, centralOffset),
  );
  response.end();
}

export function collectProductReportEntries(catalog, productCode) {
  const code = String(productCode || "").trim();
  if (!/^[\p{L}\p{N}._-]{1,64}$/u.test(code) || !Array.isArray(catalog?.reports)) return [];
  const codeKey = code.toLocaleLowerCase();
  const filePaths = new Map();
  const addFile = (filePath) => {
    if (!filePath || !existsSync(filePath)) return;
    const info = statSync(filePath);
    if (!info.isFile() || !REPORT_EXTENSIONS.has(path.extname(filePath).toLocaleLowerCase())) return;
    filePaths.set(path.resolve(filePath).toLocaleLowerCase(), path.resolve(filePath));
  };

  const reports = catalog.reports.filter((report) => (report.products || []).some(
    (product) => String(product.code || "").trim().toLocaleLowerCase() === codeKey,
  ));
  for (const report of reports) {
    const sourcePaths = [
      ...(Array.isArray(report.originalPaths) ? report.originalPaths : []),
      ...(Array.isArray(report.alternatePaths) ? report.alternatePaths : []),
    ];
    for (const rawPath of sourcePaths) {
      const filePath = String(rawPath || "");
      if (!filePath || filePath.includes("!")) continue;
      addFile(filePath);
      const directory = path.dirname(filePath);
      if (!existsSync(directory) || !statSync(directory).isDirectory()) continue;
      if (path.basename(directory).trim().toLocaleLowerCase() !== codeKey) continue;
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        if (entry.isFile()) addFile(path.join(directory, entry.name));
      }
    }
  }

  const usedNames = new Map();
  return [...filePaths.values()]
    .sort((left, right) => path.basename(left).localeCompare(path.basename(right), "zh-CN"))
    .map((filePath) => {
      const extension = path.extname(filePath);
      const stem = path.basename(filePath, extension);
      const key = path.basename(filePath).toLocaleLowerCase();
      const count = (usedNames.get(key) || 0) + 1;
      usedNames.set(key, count);
      return {
        name: `reports/${stem}${count === 1 ? "" : `-${count}`}${extension}`,
        filePath,
      };
    });
}

function sendJson(response, status, value) {
  const body = Buffer.from(JSON.stringify(value));
  response.writeHead(status, {
    "cache-control": "no-store",
    "content-length": body.length,
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
  });
  response.end(body);
}

async function readBody(request, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new RangeError("请求内容超过上限");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function imageContentType(fileName) {
  return EXTENSION_MIMES.get(path.extname(fileName).toLowerCase()) || "application/octet-stream";
}

function timestampLabel() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function imageScannerCommand() {
  const configured = String(process.env.OZERO_IMAGE_SCAN_PYTHON || "").trim();
  if (configured) return { command: configured, prefix: [] };
  const localPython = path.join(
    process.env.LOCALAPPDATA || "",
    "Programs",
    "Python",
    "Python312",
    "python.exe",
  );
  if (existsSync(localPython)) return { command: localPython, prefix: [] };
  return { command: "py", prefix: ["-3.12"] };
}

function runImageFamilyScanner({ serverUrl, imagesDirectory, spu, imageType }) {
  const scannerPath = path.join(APP_DIR, "image_family_scan.py");
  const { command, prefix } = imageScannerCommand();
  const scannerArguments = [
    ...prefix,
    scannerPath,
    "--server",
    serverUrl,
    "--images",
    imagesDirectory,
    "--spu",
    spu,
    "--type",
    imageType,
    "--write",
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(command, scannerArguments, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let errorOutput = "";
    const append = (current, chunk) => `${current}${chunk}`.slice(-12000);
    child.stdout.on("data", (chunk) => { output = append(output, chunk.toString("utf8")); });
    child.stderr.on("data", (chunk) => { errorOutput = append(errorOutput, chunk.toString("utf8")); });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("图片识别超过 55 秒，已停止"));
    }, 55000);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(output.trim());
      else reject(new Error((errorOutput || output || `图片识别退出码 ${code}`).trim()));
    });
  });
}

async function handleExport(response, store, appHtml) {
  const { state } = store.loadState();
  const snapshotState = state || { version: 1, WORKFLOW: {}, ITEMS: [] };
  const report = buildReportHtml(appHtml, snapshotState);
  const snapshotPath = path.join(store.exportsDirectory, `snapshot-${randomUUID()}.sqlite`);
  await backup(store.database, snapshotPath);

  const entries = [
    { name: "report.html", data: Buffer.from(report) },
    { name: "database/workbench.sqlite", filePath: snapshotPath },
    ...readdirSync(store.imagesDirectory, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => ({
        name: `images/${entry.name}`,
        filePath: path.join(store.imagesDirectory, entry.name),
      })),
  ];

  const fileName = `OZERO-workbench-${timestampLabel()}.zip`;
  response.writeHead(200, {
    "cache-control": "no-store",
    "content-disposition": `attachment; filename="${fileName}"`,
    "content-type": "application/zip",
    "x-content-type-options": "nosniff",
  });
  try {
    await streamZip(response, entries);
  } finally {
    await unlink(snapshotPath).catch(() => {});
  }
}

export function createWorkbenchServer({
  host,
  port,
  dataDirectory,
  pagePath = DEFAULT_PAGE_PATH,
  imageWorkbenchPath = DEFAULT_IMAGE_WORKBENCH_PATH,
  visualStoryboardPath = DEFAULT_VISUAL_STORYBOARD_PATH,
  businessSectionDemoPath = DEFAULT_BUSINESS_SECTION_DEMO_PATH,
  businessSectionViewPath = DEFAULT_BUSINESS_SECTION_VIEW_PATH,
  businessSectionBehaviorPath = DEFAULT_BUSINESS_SECTION_BEHAVIOR_PATH,
  businessSectionComponentPath = DEFAULT_BUSINESS_SECTION_COMPONENT_PATH,
  catalogPath = "",
}) {
  const store = new WorkbenchStore(dataDirectory);
  const externalLibrary = new ExternalLibrary(store);
  const collectionRoute = createCollectionRoute(store);
  const researchRoute = createResearchRoute(dataDirectory);
  const assistantRoute = createAssistantRoute(store);
  let catalog = null;
  if (catalogPath && existsSync(catalogPath)) {
    catalog = JSON.parse(readFileSync(catalogPath, "utf8"));
    catalog = { ...catalog, reports: globalThis.OzeroSourceCorrections.expandReports(catalog.reports).map(globalThis.OzeroGradeCorrections.review) };
    store.importCatalog(catalog, catalogPath);
  }
  const injectGradeCorrections = html => {
    const scripts = '<script src="/report-source-corrections.js"></script><script src="/report-grade-corrections.js"></script><script src="/report-reading.js"></script>';
    return html.includes('<script src="/report-reading.js"></script>')
      ? html.replace(/<script src="\/report-reading.js"><\/script>/g, scripts)
      : html.replace('</head>', scripts + '</head>');
  };
  const appHtml = injectGradeCorrections(readFileSync(pagePath, "utf8"));
  const imageWorkbenchHtml = injectGradeCorrections(readFileSync(imageWorkbenchPath, "utf8"));
  const visualStoryboardHtml = readFileSync(visualStoryboardPath, "utf8");
  const businessSectionDemoHtml = readFileSync(businessSectionDemoPath, "utf8");
  const businessSectionView = readFileSync(businessSectionViewPath, "utf8");
  const businessSectionBehavior = readFileSync(businessSectionBehaviorPath, "utf8");
  const businessSectionComponent = readFileSync(businessSectionComponentPath, "utf8");
  let imageFamilyScanRunning = false;

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url || "/", `http://${host}:${port}`);
      if (await assistantRoute(request, response, url)) return;
      if (await researchRoute(request, response, url)) return;
      if (await externalLibrary.route(request, response, url)) return;
      if (await collectionRoute(request, response, url)) return;

      if (request.method === "GET" && url.pathname === "/health") {
        sendJson(response, 200, {
          ok: true,
          database: path.basename(store.databasePath),
          images: store.imageCount(),
          catalog: store.catalogSummary(),
        });
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/catalog/summary") {
        sendJson(response, 200, store.catalogSummary());
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/product-reports") {
        const productCode = String(url.searchParams.get("spu") || "").trim();
        const entries = collectProductReportEntries(catalog, productCode);
        if (!entries.length) {
          sendJson(response, 404, { error: "当前产品没有找到可下载的原始检测报告" });
          return;
        }
        const asciiCode = productCode.replace(/[^A-Za-z0-9._-]/g, "-") || "product";
        const fileName = `奥哲-${productCode}-全部检测报告.zip`;
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-disposition": `attachment; filename="OZERO-${asciiCode}-test-reports.zip"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
          "content-type": "application/zip",
          "x-content-type-options": "nosniff",
          "x-ozero-report-count": String(entries.length),
        });
        await streamZip(response, entries);
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/offline-materials") {
        sendJson(response, 200, store.loadOfflineMaterials());
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/products/") && url.pathname.endsWith("/tests")) {
        const productCode = decodeURIComponent(url.pathname.slice("/api/products/".length, -"/tests".length));
        sendJson(response, 200, {
          productCode,
          groups: store.loadProductTestGroups(productCode),
        });
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/api/products/") && url.pathname.endsWith("/knowledge")) {
        const productCode = decodeURIComponent(url.pathname.slice("/api/products/".length, -"/knowledge".length));
        const knowledge = store.loadProductKnowledge(productCode);
        if (!knowledge) {
          sendJson(response, 404, { error: "没有找到这个货号的页面资料" });
          return;
        }
        sendJson(response, 200, knowledge);
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/state") {
        sendJson(response, 200, store.loadState());
        return;
      }

      if (request.method === "PUT" && url.pathname === "/api/state") {
        const body = await readBody(request, MAX_STATE_BYTES);
        const state = JSON.parse(body.toString("utf8"));
        const expectedUpdatedAt = String(request.headers["x-ozero-state-version"] || "");
        sendJson(response, 200, { ok: true, ...store.saveState(state, expectedUpdatedAt) });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/images") {
        const data = await readBody(request, MAX_IMAGE_BYTES);
        const originalName = url.searchParams.get("name") || "image";
        const mimeType = request.headers["content-type"] || "application/octet-stream";
        sendJson(response, 201, { ok: true, ...store.saveImage(originalName, mimeType, data) });
        return;
      }

      if (request.method === "POST" && url.pathname === "/api/image-families/scan") {
        const spu = String(url.searchParams.get("spu") || "").trim();
        const imageType = String(url.searchParams.get("type") || "MAIN").trim().toUpperCase();
        if (!/^[\p{L}\p{N}._-]{1,40}$/u.test(spu) || imageType !== "MAIN") {
          sendJson(response, 400, { error: "产品编号或图片类型无效" });
          return;
        }
        if (imageFamilyScanRunning) {
          sendJson(response, 409, { error: "已有图片识别正在进行" });
          return;
        }
        imageFamilyScanRunning = true;
        try {
          const address = server.address();
          const activePort = typeof address === "object" && address ? address.port : port;
          await runImageFamilyScanner({
            serverUrl: `http://${host}:${activePort}`,
            imagesDirectory: store.imagesDirectory,
            spu,
            imageType,
          });
          const family = store.loadState().state?.IMAGE_FAMILIES?.[spu];
          if (!family) throw new Error("识别完成但没有生成分组资料");
          sendJson(response, 200, { ok: true, family });
        } finally {
          imageFamilyScanRunning = false;
        }
        return;
      }

      if (request.method === "GET" && url.pathname === "/api/export") {
        await handleExport(response, store, appHtml);
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/data/images/")) {
        const fileName = path.basename(decodeURIComponent(url.pathname.slice("/data/images/".length)));
        const filePath = path.join(store.imagesDirectory, fileName);
        if (!fileName || !existsSync(filePath) || !statSync(filePath).isFile()) {
          sendJson(response, 404, { error: "图片不存在" });
          return;
        }
        const file = await readFile(filePath);
        response.writeHead(200, {
          "cache-control": "private, max-age=31536000, immutable",
          "content-length": file.length,
          "content-type": imageContentType(fileName),
          "x-content-type-options": "nosniff",
        });
        response.end(file);
        return;
      }

      if (request.method === "GET" && url.pathname.startsWith("/data/offline-assets/")) {
        const relativePath = decodeURIComponent(url.pathname.slice("/data/offline-assets/".length));
        const filePath = resolveOfflineAssetPath(store.offlineAssetsDirectory, relativePath);
        if (!filePath || !existsSync(filePath) || !statSync(filePath).isFile()) {
          sendJson(response, 404, { error: "线下物料不存在" });
          return;
        }
        const fileInfo = statSync(filePath);
        const headers = {
          "cache-control": "private, max-age=86400",
          "content-length": fileInfo.size,
          "content-type": offlineAssetContentType(filePath),
          "x-content-type-options": "nosniff",
        };
        if (url.searchParams.get("download") === "1") {
          headers["content-disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(filePath))}`;
        }
        response.writeHead(200, headers);
        createReadStream(filePath).pipe(response);
        return;
      }

      if (request.method === "GET" && ["/", "/index.html"].includes(url.pathname)) {
        const body = Buffer.from(appHtml);
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-length": body.length,
          "content-type": "text/html; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        response.end(body);
        return;
      }

      if (request.method === "GET" && ["/section-demo", "/section-demo.html"].includes(url.pathname)) {
        const body = Buffer.from(businessSectionDemoHtml);
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-length": body.length,
          "content-type": "text/html; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        response.end(body);
        return;
      }

      if (request.method === "GET" && ["/report-source-corrections.js", "/report-grade-corrections.js", "/manual-layout.css", "/manual-layout.js", "/report-reading.js", "/assistant-sidebar.css", "/assistant-sidebar.js", "/gallery-workspace.css", "/gallery-workspace.js", "/gallery-layout.css", "/gallery-layout.js"].includes(url.pathname)) {
        const body = readFileSync(path.join(APP_DIR, url.pathname.slice(1)));
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-length": body.length,
          "content-type": url.pathname.endsWith(".css") ? "text/css; charset=utf-8" : "text/javascript; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        response.end(body);
        return;
      }
      if (request.method === "GET" && url.pathname === "/business-section-view.js") {
        const body = Buffer.from(businessSectionView);
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-length": body.length,
          "content-type": "text/javascript; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        response.end(body);
        return;
      }

      if (request.method === "GET" && url.pathname === "/business-section-behavior.js") {
        const body = Buffer.from(businessSectionBehavior);
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-length": body.length,
          "content-type": "text/javascript; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        response.end(body);
        return;
      }

      if (request.method === "GET" && url.pathname === "/business-section-component.js") {
        const body = Buffer.from(businessSectionComponent);
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-length": body.length,
          "content-type": "text/javascript; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        response.end(body);
        return;
      }

      if (request.method === "GET" && ["/images", "/images.html"].includes(url.pathname)) {
        const body = Buffer.from(imageWorkbenchHtml);
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-length": body.length,
          "content-type": "text/html; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        response.end(body);
        return;
      }

      if (request.method === "GET" && ["/visual-storyboard", "/visual-storyboard.html"].includes(url.pathname)) {
        const body = Buffer.from(visualStoryboardHtml);
        response.writeHead(200, {
          "cache-control": "no-store",
          "content-length": body.length,
          "content-type": "text/html; charset=utf-8",
          "x-content-type-options": "nosniff",
        });
        response.end(body);
        return;
      }

      sendJson(response, 404, { error: "页面不存在" });
    } catch (error) {
      const status = error instanceof StaleStateError ? 409 : error instanceof RangeError ? 413 : error instanceof SyntaxError ? 400 : 500;
      console.error(`[ozero-workbench] request failed: ${error.message}`);
      if (!response.headersSent) sendJson(response, status, { error: error.message });
      else response.destroy(error);
    }
  });

  server.on("close", () => { externalLibrary.close(); store.close(); });
  return { server, store };
}

function argumentValue(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

async function main() {
  const host = argumentValue("--host", "127.0.0.1");
  const port = Number(argumentValue("--port", process.env.OZERO_WORKBENCH_PORT || "5090"));
  const dataDirectory = process.env.OZERO_WORKBENCH_DATA || DEFAULT_DATA_DIR;
  const pagePath = process.env.OZERO_PAGE_PATH || DEFAULT_PAGE_PATH;
  const catalogPath = process.env.OZERO_CATALOG_PATH || "";
  const { server } = createWorkbenchServer({ host, port, dataDirectory, pagePath, catalogPath });

  const stop = () => server.close(() => process.exit(0));
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  server.listen(port, host, () => {
    console.log(`[ozero-workbench] started http://${host}:${port}`);
  });
}

if (path.resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[ozero-workbench] startup failed: ${error.message}`);
    process.exitCode = 1;
  });
}
