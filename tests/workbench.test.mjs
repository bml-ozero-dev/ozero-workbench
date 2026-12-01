import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";

import {
  WorkbenchStore,
  buildReportHtml,
  buildZipBuffer,
  createWorkbenchServer,
  listZipEntryNames,
  resolveOfflineAssetPath,
} from "../server.mjs";

// 提取顶层函数时不限制参数签名；行为断言由真实函数在隔离上下文中执行。
function pageFunction(html, name) {
  const match = html.match(new RegExp(`^function ${name}\\([^\\n]*?\\{(?:[^\\n]*\\}|[\\s\\S]*?^\\})`, "m"));
  assert.ok(match, `缺少页面函数：${name}`);
  return match[0];
}

test("产品身份支持货号与中文名共同搜索，并可即时新建品类后归类", async () => {
  const html = await readFile(new URL("../images.html", import.meta.url), "utf8");
  const source = html.match(/\/\* PRODUCT_IDENTITY_MODEL_START \*\/([\s\S]*?)\/\* PRODUCT_IDENTITY_MODEL_END \*\//);
  assert.ok(source, "缺少统一产品身份模型");

  const context = vm.createContext({});
  vm.runInContext(source[1], context);
  const names = { TD006: "高尔夫羊皮手套" };
  const categories = { golf: "高尔夫手套", uncategorized: "待归类" };
  const assignments = {};
  const confirmed = {};

  assert.equal(context.productIdentityMatchesQuery("TD006", "TD006 羊皮", names), true);
  assert.equal(context.productIdentityMatchesQuery("TD006", "粉色", names), false);
  const navigationProducts = [{ spu: "TD006" }, { spu: "GLV8008" }, { spu: "5011" }];
  const navigationNames = { TD006: "高尔夫羊皮手套", GLV8008: "鹿皮冬季手套", "5011": "复古羊皮骑行手套" };
  assert.deepEqual(JSON.parse(JSON.stringify(context.productNavigationMatches(navigationProducts, "", navigationNames, "GLV8008").map(item => item.spu))), ["GLV8008"]);
  assert.deepEqual(JSON.parse(JSON.stringify(context.productNavigationMatches(navigationProducts, "TD006 羊皮", navigationNames, "GLV8008").map(item => item.spu))), ["TD006"]);
  assert.deepEqual(JSON.parse(JSON.stringify(context.productIdentityRecord("TD006", names, assignments, categories))), {
    code: "TD006",
    name: "高尔夫羊皮手套",
    categoryKey: "uncategorized",
    categoryName: "待归类",
  });

  assert.deepEqual(JSON.parse(JSON.stringify(context.createProductCategory(categories, " 冬季手套 ", "winter"))), {
    key: "winter",
    name: "冬季手套",
    created: true,
  });
  assert.equal(context.assignProductCategory(assignments, "TD006", "winter", categories, confirmed), true);
  assert.equal(context.productIdentityRecord("TD006", names, assignments, categories, confirmed).categoryName, "冬季手套");
  assert.equal(context.createProductCategory(categories, "冬季手套", "duplicate").created, false);

  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length, "页面缺少脚本");
  assert.doesNotThrow(() => new vm.Script(scripts.at(-1)[1]));
});

test("旧版自动写入的品类在未发生人工归类时回到待归类", async () => {
  const html = await readFile(new URL("../images.html", import.meta.url), "utf8");
  const source = html.match(/\/\* PRODUCT_IDENTITY_MODEL_START \*\/([\s\S]*?)\/\* PRODUCT_IDENTITY_MODEL_END \*\//);
  assert.ok(source, "缺少统一产品身份模型");

  const context = vm.createContext({});
  vm.runInContext(source[1], context);
  const legacy = { TD006: "golf", GLV8008: "golf", SWM0040: "swim" };
  const migrated = context.migrateLegacyProductCategories(legacy, 9);
  assert.deepEqual(JSON.parse(JSON.stringify(migrated)), { assignments: {}, migrated: true });

  const manuallyChanged = { ...legacy, TD006: "winter" };
  const preserved = context.migrateLegacyProductCategories(manuallyChanged, 9);
  assert.deepEqual(JSON.parse(JSON.stringify(preserved)), { assignments: manuallyChanged, migrated: false });

  const categories = { golf: "高尔夫手套", uncategorized: "待归类" };
  const names = { TD006: "高尔夫羊皮手套" };
  assert.equal(context.productIdentityRecord("TD006", names, legacy, categories, {}).categoryKey, "uncategorized");

  const confirmed = {};
  assert.equal(context.assignProductCategory(legacy, "TD006", "golf", categories, confirmed), true);
  assert.deepEqual(JSON.parse(JSON.stringify(confirmed)), { TD006: "golf" });
  assert.equal(context.productIdentityRecord("TD006", names, legacy, categories, confirmed).categoryKey, "golf");
});

test("产品手册保存时保留图片整理页独有资料", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ozero-shared-identity-"));
  const store = new WorkbenchStore(root);

  try {
    const [manualHtml, imageHtml] = await Promise.all([
      readFile(new URL("../index.html", import.meta.url), "utf8"),
      readFile(new URL("../images.html", import.meta.url), "utf8"),
    ]);
    for (const html of [manualHtml, imageHtml]) {
      assert.match(html, /data-product-name/);
      assert.match(html, /中文名和品类会同步到两个页面/);
      assert.match(html, /PRODUCT_CATEGORY_CONFIRMATIONS/);
      const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
      assert.ok(scripts.length, "页面缺少脚本");
      assert.doesNotThrow(() => new vm.Script(scripts.at(-1)[1]));
    }
    assert.match(manualHtml, /snapshot-product-name/);
    assert.match(manualHtml, /productCategoryChipHtml\(cur\.spu\)/);

    const first = store.saveState({
      version: 11,
      NAMES: { TD006: "高尔夫羊皮手套" },
      PRODCAT: { TD006: "golf" },
      PRODUCT_CATEGORY_CONFIRMATIONS: { TD006: "golf" },
      CATNAME: { golf: "高尔夫手套", uncategorized: "待归类" },
      IMAGE_SORTER_TARGETS: { TD006: ["TD006", "5043"] },
    });

    store.saveState({ version: 7, NAMES: { TD006: "高尔夫羊皮手套" } }, first.updatedAt);
    const saved = store.loadState().state;

    assert.deepEqual(saved.PRODCAT, { TD006: "golf" });
    assert.deepEqual(saved.PRODUCT_CATEGORY_CONFIRMATIONS, { TD006: "golf" });
    assert.deepEqual(saved.CATNAME, { golf: "高尔夫手套", uncategorized: "待归类" });
    assert.deepEqual(saved.IMAGE_SORTER_TARGETS, { TD006: ["TD006", "5043"] });
    assert.equal(saved.version, 11);
  } finally {
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("页面资料会形成可按货号调用的数据库知识记录", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ozero-product-knowledge-"));
  const store = new WorkbenchStore(root);

  try {
    const first = store.saveState({
      version: 12,
      NAMES: { TD006: "高尔夫羊皮手套" },
      CATNAME: { golf: "高尔夫手套", uncategorized: "待归类" },
      PRODCAT: { TD006: "golf" },
      PRODUCT_CATEGORY_CONFIRMATIONS: { TD006: "golf" },
      PRODMAT: { TD006: "羊皮、弹力面料" },
      PTEST: { TD006: "耐磨与抓握待确认" },
      PSELL: { TD006: "柔软贴合，挥杆抓握稳定" },
      PRODUCT_SELLING_POINTS: { TD006: [{ title: "柔软贴合", status: "已确认" }] },
      PRODUCT_TECH_RESEARCH: { TD006: { status: "整理中" } },
      PRODUCT_PRE_RESEARCH: { TD006: { status: "已整理" } },
      ITEMS: [
        { id: 1, spu: "TD006", url: "/data/images/a.png", filename: "a.png", batch: "2606", listingId: "TB-A", type: "MAIN" },
        { id: 2, spu: "5043", url: "/data/images/b.png", filename: "b.png", batch: "2607", listingId: "TB-B", type: "DETAIL" },
      ],
      PRODUCT_IMAGE_RELATIONS: {
        "golf-glove": {
          "url:/data/images/a.png": { products: ["TD006"], skus: { TD006: ["S1"] }, role: "MAIN" },
          "url:/data/images/b.png": { products: ["TD006"], skus: {}, role: "DETAIL" },
        },
      },
    });

    const knowledge = store.loadProductKnowledge("TD006");
    assert.equal(knowledge.code, "TD006");
    assert.equal(knowledge.chineseName, "高尔夫羊皮手套");
    assert.deepEqual(knowledge.category, { key: "golf", name: "高尔夫手套" });
    assert.equal(knowledge.material, "羊皮、弹力面料");
    assert.equal(knowledge.testSummary, "耐磨与抓握待确认");
    assert.equal(knowledge.sellingSummary, "柔软贴合，挥杆抓握稳定");
    assert.deepEqual(knowledge.sellingPoints, [{ title: "柔软贴合", status: "已确认" }]);
    assert.deepEqual(knowledge.technicalResearch, { status: "整理中" });
    assert.deepEqual(knowledge.preResearch, { status: "已整理" });
    assert.deepEqual(knowledge.images, [
      {
        familyKey: "golf-glove",
        assetKey: "url:/data/images/a.png",
        url: "/data/images/a.png",
        filename: "a.png",
        role: "MAIN",
        skus: ["S1"],
        batches: ["2606"],
        listingIds: ["TB-A"],
      },
      {
        familyKey: "golf-glove",
        assetKey: "url:/data/images/b.png",
        url: "/data/images/b.png",
        filename: "b.png",
        role: "DETAIL",
        skus: [],
        batches: ["2607"],
        listingIds: ["TB-B"],
      },
    ]);

    store.saveState({ NAMES: { TD006: "高尔夫羊皮手套（新版）" } }, first.updatedAt);
    const updated = store.loadProductKnowledge("TD006");
    assert.equal(updated.chineseName, "高尔夫羊皮手套（新版）");
    assert.deepEqual(updated.category, { key: "golf", name: "高尔夫手套" });
    assert.equal(updated.images.length, 2);
  } finally {
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("图片子款共享父产品知识并保留独立名称与图库", async () => {
  for (const page of ["../index.html", "../images.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const source = html.match(/\/\* PRODUCT_IDENTITY_MODEL_START \*\/([\s\S]*?)\/\* PRODUCT_IDENTITY_MODEL_END \*\//);
    assert.ok(source, `${page} 缺少产品身份模型`);
    const context = vm.createContext({});
    vm.runInContext(source[1], context);
    const names = { TD005: "超纤高尔夫手套" };
    const variants = {};
    const black = context.createProductIdentityDraft(names, variants, {
      name: "黑色超纤高尔夫手套",
      parentCode: "TD005",
    });
    assert.deepEqual(JSON.parse(JSON.stringify(black)), {
      code: "TD005-B",
      name: "黑色超纤高尔夫手套",
      parentCode: "TD005",
      attribute: "黑色",
      temporary: false,
    });
    assert.equal(context.productKnowledgeCode("TD005-B", variants), "TD005");
    assert.equal(context.productIdentityMatchesQuery("TD005-B", "TD005 超纤", names, variants), true);
    assert.equal(context.productIdentityMatchesQuery("TD005-B", "黑色", names, variants), true);
    const duplicate = context.createProductIdentityDraft(names, variants, {
      name: "黑色超纤手套二号图库",
      parentCode: "TD005",
    });
    assert.equal(duplicate.code, "TD005-B2");
    const independent = context.createProductIdentityDraft(names, variants, {
      name: "全新产品",
    });
    assert.equal(independent.code, "待编号-001");
    assert.equal(context.productKnowledgeCode(independent.code, variants), independent.code);
    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length, "页面缺少脚本");
    assert.doesNotThrow(() => new vm.Script(scripts.at(-1)[1]));
  }

  const root = await mkdtemp(path.join(tmpdir(), "ozero-variant-knowledge-"));
  const store = new WorkbenchStore(root);
  try {
    store.saveState({
      version: 13,
      NAMES: {
        TD005: "超纤高尔夫手套",
        "TD005-B": "黑色超纤高尔夫手套",
      },
      PRODUCT_VARIANTS: {
        "TD005-B": { parentCode: "TD005", attribute: "黑色" },
      },
      CATNAME: { golf: "高尔夫手套", uncategorized: "待归类" },
      PRODCAT: { TD005: "golf" },
      PRODUCT_CATEGORY_CONFIRMATIONS: { TD005: "golf" },
      PRODMAT: { TD005: "超纤革、弹力面料" },
      PTEST: { TD005: "抓握与耐磨待确认" },
      PSELL: { TD005: "轻薄贴合" },
      PRODUCT_SELLING_POINTS: { TD005: [{ title: "轻薄贴合", status: "已确认" }] },
      PRODUCT_TECH_RESEARCH: { TD005: [{ technology: "超纤掌面" }] },
      PRODUCT_PRE_RESEARCH: { TD005: { status: "已整理" } },
      ITEMS: [
        { id: 1, spu: "TD005-B", url: "/data/images/black.png", filename: "black.png", batch: "2609", listingId: "SORTER-TB", type: "MAIN" },
      ],
      PRODUCT_IMAGE_RELATIONS: {
        "golf-glove": {
          "url:/data/images/black.png": { products: ["TD005-B"], skus: {}, role: "MAIN" },
        },
      },
    });

    const child = store.loadProductKnowledge("TD005-B");
    assert.equal(child.code, "TD005-B");
    assert.equal(child.chineseName, "黑色超纤高尔夫手套");
    assert.deepEqual(child.parentProduct, { code: "TD005", name: "超纤高尔夫手套" });
    assert.equal(child.material, "超纤革、弹力面料");
    assert.equal(child.sellingSummary, "轻薄贴合");
    assert.deepEqual(child.images.map((image) => image.url), ["/data/images/black.png"]);
    const parent = store.loadProductKnowledge("TD005");
    assert.equal(parent.images.length, 0);
  } finally {
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("图库拖放可批量建立货号归属并把已导入图片复用到另一链接", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const source = html.match(/\/\* GALLERY_RELATION_MODEL_START \*\/([\s\S]*?)\/\* GALLERY_RELATION_MODEL_END \*\//);
  assert.ok(source, "缺少产品族图库关系模型");

  const context = vm.createContext({});
  vm.runInContext(source[1], context);
  const relations = {};

  assert.equal(context.addGalleryProductRelation(relations, "golf-glove", "image-1", "TD006"), true);
  assert.equal(context.addGalleryProductRelation(relations, "golf-glove", "image-1", "TD006"), false);
  assert.equal(context.addGalleryProductRelation(relations, "golf-glove", "image-1", "TD005"), true);
  assert.equal(context.addGallerySkuRelation(relations, "golf-glove", "image-1", "TD006", "S1"), true);
  assert.equal(context.addGalleryProductRelations(relations, "golf-glove", ["image-2", "image-3"], "5043"), 2);

  const items = [
    { id: 1, spu: "TD006", listingId: "TB-A", channel: "TB", batch: "2606", type: "MAIN", sku: "NA", seq: "01", url: "/images/a.jpg", imageTests: [{ tested: true }] },
    { id: 2, spu: "TD006", listingId: "TB-A", channel: "TB", batch: "2606", type: "MAIN", sku: "NA", seq: "02", url: "/images/b.jpg", imageTests: [] },
  ];
  const copied = context.copyGalleryItemsToListing(items, [1, 2, 1], { spu: "TD006", listingId: "TB-B", channel: "TB", batch: "2606", type: "MAIN", by: "小林" });
  assert.equal(copied.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(copied.map(item => [item.listingId, item.seq, item.url, item.imageTests]))), [
    ["TB-B", "01", "/images/a.jpg", []],
    ["TB-B", "02", "/images/b.jpg", []],
  ]);

  assert.deepEqual(JSON.parse(JSON.stringify(relations)), {
    "golf-glove": {
      "image-1": {
        products: ["TD006", "TD005"],
        skus: { TD006: ["S1"] },
      },
      "image-2": { products: ["5043"], skus: {} },
      "image-3": { products: ["5043"], skus: {} },
    },
  });
  assert.match(html, /data-gallery-level="family"/);
  assert.match(html, /data-gallery-level="product"/);
  assert.match(html, /\.product-family-asset img\{[^}]*object-fit:contain/);
  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length, "页面缺少脚本");
  assert.doesNotThrow(() => new vm.Script(scripts.at(-1)[1]));
});

test("资料、图片和验收包能完整保存到离线工作目录", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ozero-workbench-"));
  const store = new WorkbenchStore(root);

  try {
    const catalog = {
      reports: [
        {
          id: "报告-黄色",
          title: "8007黄色延展测试",
          reportNo: "黄色-001",
          products: [{ code: "8007", productName: "鹿皮冬季保暖手套", confidence: "高" }],
          items: [{
            id: "项目-黄色",
            name: "抗撕裂性",
            shortName: "抗撕裂",
            sample: "黄色掌面",
            standard: "EN 388:2016",
            display: { kind: "grade", value: "2", max: 4, valueText: "2级" },
            reviewRequired: false,
            variants: [],
          }],
        },
        {
          id: "报告-灰色",
          title: "8007灰色延展测试",
          reportNo: "灰色-001",
          products: [{ code: "8007", productName: "鹿皮冬季保暖手套", confidence: "高" }],
          items: [{
            id: "项目-灰色",
            name: "抗撕裂性",
            shortName: "抗撕裂",
            sample: "灰色掌面",
            standard: "EN 388:2016",
            display: { kind: "grade", value: "2", max: 4, valueText: "2级" },
            reviewRequired: false,
            variants: [],
          }],
        },
      ],
    };
    store.importCatalog(catalog, "测试资料.json");
    assert.deepEqual(store.catalogSummary(), {
      reports: 2,
      mappedReports: 2,
      unmappedReports: 0,
      products: 1,
      productTestGroups: 1,
      repeatedSameGroups: 1,
      repeatedMixedGroups: 0,
      reviewOnlyGroups: 0,
    });
    const [tearGroup] = store.loadProductTestGroups("8007");
    assert.equal(tearGroup.classification, "repeated_same");
    assert.equal(tearGroup.sources.length, 2);
    assert.deepEqual(tearGroup.sources.map((row) => row.reportTitle), [
      "8007黄色延展测试",
      "8007灰色延展测试",
    ]);

    const state = {
      version: 1,
      WORKFLOW: {
        TD006: {
          listingUrl: "https://example.test/product/TD006",
          currentPrice: "99.00",
        },
      },
      ITEMS: [],
    };

    const firstSave = store.saveState(state);
    assert.deepEqual(store.loadState().state, state);

    const image = Buffer.from("not-a-real-image-but-stored-as-binary");
    const saved = store.saveImage("主图.png", "image/png", image);
    assert.match(saved.url, /^\/data\/images\/[a-f0-9]{64}\.png$/);
    assert.deepEqual(await readFile(path.join(root, "images", saved.storedName)), image);

    state.ITEMS.push({ spu: "TD006", url: saved.url, filename: "主图.png" });
    store.saveState(state, firstSave.updatedAt);

    const template = "<!doctype html><body><script>window.booted=true;</script></body>";
    const report = buildReportHtml(template, state);
    assert.match(report, /window\.__OZERO_EXPORT_STATE__/);
    assert.match(report, /images\/[a-f0-9]{64}\.png/);

    const zip = buildZipBuffer([
      { name: "report.html", data: Buffer.from(report) },
      { name: "database/workbench.sqlite", data: await readFile(store.databasePath) },
      { name: `images/${saved.storedName}`, data: image },
    ]);

    assert.deepEqual(listZipEntryNames(zip), [
      "report.html",
      "database/workbench.sqlite",
      `images/${saved.storedName}`,
    ]);
  } finally {
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("前期背景调查保持原页面并用三个轻量视图承接资料", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const source = html.match(/\/\* PRE_RESEARCH_MODEL_START \*\/([\s\S]*?)\/\* PRE_RESEARCH_MODEL_END \*\//);
  assert.ok(source, "缺少前期背景调查解析模型");

  const context = vm.createContext({});
  vm.runInContext(source[1], context);
  const preview = context.buildPreResearchPreview(
    "连续防雾 990 秒，透光率未跌破 80%；UVB 阻隔 99.91%，报告编号待确认。",
    "泳镜五点.pdf",
  );

  assert.deepEqual(
    JSON.parse(JSON.stringify(preview.items.map((item) => item.functionKey))),
    ["antiFog", "uvProtection"],
  );
  assert.equal(preview.items[0].sourceTitle, "泳镜五点.pdf");
  assert.match(preview.items[0].sourceText, /990 秒/);
  assert.match(preview.items[1].sourceText, /99\.91%/);
  assert.ok(preview.items.every((item) => item.status === "待确认"));

  assert.match(html, /id="preResearchView"/);
  assert.match(html, /data-go-pre-research/);
  assert.match(html, /data-pre-view="summary"/);
  assert.match(html, /data-pre-view="functions"/);
  assert.match(html, /data-pre-view="evidence"/);
  assert.match(html, /data-pre-panel="summary"/);
  assert.match(html, /data-pre-panel="functions"/);
  assert.match(html, /data-pre-panel="evidence"/);
  assert.match(html, /id="preResearchEvidenceDesk"/);
  assert.match(html, /PRODUCT_PRE_RESEARCH/);
  assert.match(html, /前期背景调查整理规则/);

  const manualProfile = html.match(/function renderManualProfile\([\s\S]*?function renderManualPricing\(/);
  assert.ok(manualProfile, "缺少产品手册渲染函数");
  assert.match(manualProfile[0], /renderManualEvidence\(cur\.spu\)/);
  assert.match(manualProfile[0], /data-go-research/);
  assert.match(manualProfile[0], /data-go-evidence-research/);

  const researchView = html.match(/<div id="researchView"[\s\S]*?<div id="competitorView"/);
  assert.ok(researchView, "缺少原产品研究页面");
  assert.match(researchView[0], /id="researchEvidenceDesk"/);
  assert.match(researchView[0], /完整报告、测试条件、参照数据和结论边界/);
});

test("产品手册搜索能够找到只有检测资料、尚无真实图片的产品", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const identity = html.match(/\/\* PRODUCT_IDENTITY_MODEL_START \*\/([\s\S]*?)\/\* PRODUCT_IDENTITY_MODEL_END \*\//);
  assert.ok(identity);
  const element = (_tag, className) => ({className, children: [], dataset: {}, appendChild(child) {this.children.push(child);}});
  const nodes = {'#prow': element(), '#search': {value:'report01'}, '#boardView': element()};
  const context = vm.createContext({
    ITEMS: [{spu:'PHOTO01',batch:'2606',url:'/photo.jpg'}], NAMES: {PHOTO01:'图片手套'},
    PRODUCT_VARIANTS:{}, PRODUCT_BATCHES:{}, PRODUCT_TASKS:{}, PRODUCT_FAMILY_DEFS:{},
    AUTO_PRODUCT_MANUALS:{REPORT01:{name:'耐磨检测手套'},REPORT01EN388:{name:'检测标准别名'}},
    REPORT_STANDARD_ALIAS_TO_BASE:{REPORT01EN388:'REPORT01'},
    CATNAME:{golf:'高尔夫'}, CATALOG_LAYOUT:{categories:[],products:[]}, activeCategory:'golf',
    cur:{spu:'PHOTO01',batch:'2606'}, categoryOverviewOpen:false,
    importedManualOf:()=>null, catOf:()=> 'golf', catalogOrdered:items=>items,
    $:selector=>nodes[selector], el:element, renderCatalogDirectory:()=>{},
    productIdentityInlineHtml:code=>code, render:()=>{},
  });
  vm.runInContext(identity[1]+'\n'+[
    'canonicalProductCode','productAliasCodesOf','productNavigationName','productMatchesQuery',
    'products','intakeVisible','categoryProductsOf','catalogSearchProducts','renderProw',
  ].map(name=>pageFunction(html,name)).join('\n'),context);
  assert.deepEqual(Array.from(context.categoryProductsOf('golf'),p=>p.spu),['PHOTO01']);
  for(const query of ['report01','耐磨检测','REPORT01EN388']){
    nodes['#search'].value=query;nodes['#prow'].children=[];
    context.renderProw();
    const buttons=nodes['#prow'].children.find(node=>node.className==='catalog-product-list').children;
    assert.deepEqual(buttons.map(button=>button.innerHTML),['REPORT01'],`只有检测资料的产品必须能用 ${query} 搜到，且别名不重复展示`);
    buttons[0].onclick();assert.equal(context.cur.spu,'REPORT01');
  }
  assert.equal(context.catalogSearchProducts('不存在的产品').length,0);
});

test("线下物料按板面绑定预览与源文件并提供独立页面", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ozero-offline-materials-"));
  const store = new WorkbenchStore(root);

  try {
    const collectionDirectory = path.join(
      store.offlineAssetsDirectory,
      "golf",
      "field-board-1x4m",
      "2025-06",
    );
    await mkdir(path.join(collectionDirectory, "previews"), { recursive: true });
    await mkdir(path.join(collectionDirectory, "sources"), { recursive: true });
    await writeFile(path.join(collectionDirectory, "previews", "board-01.jpg"), "preview");
    await writeFile(path.join(collectionDirectory, "sources", "board-01.psd"), "source");
    await writeFile(path.join(store.offlineAssetsDirectory, "manifest.json"), JSON.stringify({
      version: 1,
      collections: [{
        id: "golf-field-board-1x4m-2025-06",
        category: "高尔夫",
        title: "场下板子",
        items: [{
          id: "board-01",
          preview: "golf/field-board-1x4m/2025-06/previews/board-01.jpg",
          source: "golf/field-board-1x4m/2025-06/sources/board-01.psd",
        }],
      }],
    }));

    const manifest = store.loadOfflineMaterials();
    assert.equal(manifest.collections[0].items.length, 1);
    assert.equal(
      resolveOfflineAssetPath(store.offlineAssetsDirectory, manifest.collections[0].items[0].preview),
      path.join(collectionDirectory, "previews", "board-01.jpg"),
    );
    assert.equal(resolveOfflineAssetPath(store.offlineAssetsDirectory, "../workbench.sqlite"), null);

    const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
    assert.match(html, /data-work-view="offline-materials"/);
    assert.match(html, /id="offlineMaterialView"/);
    assert.match(html, /\/api\/offline-materials/);
    assert.match(html, /\.offline-board-preview img\{[^}]*object-fit:contain/);
  } finally {
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("视觉编排页通过独立入口复用同一套工作台服务", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ozero-visual-storyboard-"));
  const { server } = createWorkbenchServer({
    host: "127.0.0.1",
    port: 0,
    dataDirectory: root,
    pagePath: new URL("../index.html", import.meta.url),
    visualStoryboardPath: new URL("../visual-storyboard.html", import.meta.url),
  });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    const origin = `http://127.0.0.1:${address.port}`;

    const pageResponse = await fetch(`${origin}/visual-storyboard.html`);
    assert.equal(pageResponse.status, 200);
    assert.match(pageResponse.headers.get("content-type") || "", /^text\/html/);
    const visualHtml = await pageResponse.text();
    const fullScript = visualHtml.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(fullScript, "缺少视觉编排脚本");
    assert.doesNotThrow(() => new vm.Script(fullScript[1]));
    assert.match(visualHtml, /id="storyboardApp"/);
    assert.match(visualHtml, /id="referenceStudio"/);
    assert.match(visualHtml, /data-drop-frame/);
    assert.match(visualHtml, /frame-reference-guide/);
    assert.match(visualHtml, /class="workspace-toolbar"/);
    assert.match(visualHtml, /id="referenceBoardDrawer"/);
    assert.match(visualHtml, /data-candidate-strip/);
    assert.match(visualHtml, /data-content-tab="points"/);
    assert.match(visualHtml, /data-delete-point/);
    assert.match(visualHtml, /scheduleAutoSave/);

    const source = visualHtml.match(/\/\* VISUAL_REFERENCE_MODEL_START \*\/([\s\S]*?)\/\* VISUAL_REFERENCE_MODEL_END \*\//);
    assert.ok(source, "缺少视觉参考素材模型");
    const context = vm.createContext({});
    vm.runInContext(source[1], context);
    const library = context.buildVisualReferenceLibrary({
      ITEMS: [
        { id: "image-1", spu: "SWM0040", url: "/data/images/one.png", filename: "泳镜正面.png" },
        { id: "image-2", spu: "SWM0040", url: "/data/images/one.png", filename: "重复图片.png" },
      ],
      VISUAL_REFERENCES: {
        SWM0040: [null, {
          id: "finished-1",
          title: "泳镜首图最终版本",
          pages: [{ id: "page-1", url: "/data/images/reference.png", name: "第 01 页" }],
          imageReferences: [
            { id: "image-ref-1", url: "/data/images/crop.png", name: "第 01 页 · 图片 01", page: 1, slot: "C", role: "套装全家福", decisionTask: "确认收到什么" },
            { id: "image-ref-2", url: "/data/images/scene.png", name: "第 04 页 · 图片 01", page: 4, slot: "F", role: "真实佩戴场景", decisionTask: "理解使用情境" },
          ],
          copyReferences: [
            { id: "copy-ref-1", title: "60 分钟不起雾", copy: "60 分钟不起雾", page: 14, status: "待实测", slots: ["B", "D"] },
            { id: "copy-ref-2", title: "4 in 1", copy: "4 in 1 · 下水配件一次配齐", page: 3, status: "待确认", slots: ["C"] },
          ],
        }],
      },
      BENCHMARKS: [{
        id: "benchmark-1",
        spu: "SWM0040",
        brand: "同行品牌",
        sections: [{ id: "section-1", title: "首图参考", imageUrl: "/data/images/benchmark.png" }],
      }],
    }, "SWM0040");

    assert.deepEqual(JSON.parse(JSON.stringify(library.images.map((item) => [item.kind, item.url]))), [
      ["image", "/data/images/crop.png"],
      ["image", "/data/images/scene.png"],
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(context.groupVisualReferencesBySlot(library.images))), {
      C: [{ id: "image-ref-1", role: "套装全家福", decisionTask: "确认收到什么" }],
      F: [{ id: "image-ref-2", role: "真实佩戴场景", decisionTask: "理解使用情境" }],
    });
    assert.deepEqual(
      JSON.parse(JSON.stringify(context.visualReferencesForFrame(library.images, "C").map((item) => item.id))),
      ["image-ref-1"],
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(context.visualCopiesForFrame(library.copies, "C").map((item) => item.id))),
      ["copy-ref-2"],
    );
    assert.deepEqual(JSON.parse(JSON.stringify(context.visualCopiesForFrame(library.copies, "A"))), []);
    assert.equal(context.preferredVisualReferenceSpu({
      VISUAL_REFERENCES: {
        SWM0040: [{ id: "finished-1", imageReferences: [{ id: "image-ref-1", url: "/data/images/crop.png" }] }],
      },
    }, ["TD006", "SWM0040"], "TD006"), "SWM0040");
    assert.equal(context.preferredVisualReferenceSpu({
      VISUAL_REFERENCES: {
        SWM0040: [{ id: "finished-1", imageReferences: [{ id: "image-ref-1", url: "/data/images/crop.png" }] }],
      },
    }, ["TD006", "SWM0040"], "SWM0040"), "SWM0040");
    const frameNames = context.normalizeFrameCopyNames({
      referenceNames: { "copy-ref-1": "清晰防雾" },
      customNames: [{ id: "name-1", name: "泳池训练" }],
    });
    assert.equal(context.frameCopyDisplayName(frameNames, library.copies[0]), "清晰防雾");
    assert.equal(library.copies[0].copy, "60 分钟不起雾");
    assert.deepEqual(JSON.parse(JSON.stringify(frameNames.customNames)), [{ id: "name-1", name: "泳池训练" }]);
    assert.deepEqual(JSON.parse(JSON.stringify(library.pages.map((item) => [item.kind, item.url]))), [
      ["page", "/data/images/reference.png"],
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(library.copies.map((item) => [item.kind, item.copy, item.status]))), [
      ["copy", "60 分钟不起雾", "待实测"],
      ["copy", "4 in 1 · 下水配件一次配齐", "待确认"],
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(context.buildVisualReferenceAssets({
      VISUAL_REFERENCES: { SWM0040: [{ imageReferences: [{ id: "image-ref-1", url: "/data/images/crop.png" }] }] },
    }, "SWM0040").map((item) => item.url))), ["/data/images/crop.png"]);
    assert.deepEqual(
      JSON.parse(JSON.stringify(context.acceptVisualFiles([
        { name: "a.png", type: "image/png" },
        { name: "b.JPG", type: "" },
        { name: "notes.txt", type: "text/plain" },
      ]).map((file) => file.name))),
      ["a.png", "b.JPG"],
    );
    const contentState = {
      PRODUCT_SELLING_POINTS: {
        SWM0040: [{ id: "SP-1", name: "清晰防雾", sentence: "长时间游泳也保持视野清晰" }],
      },
      PRODUCT_KEYWORDS_BY_PRODUCT: {
        SWM0040: ["防雾", { id: "keyword-2", text: "泳池训练" }, "防雾"],
      },
      PRODUCT_SCENES_BY_PRODUCT: {
        SWM0040: [{ id: "scene-1", name: "泳池训练", doing: "持续游泳与转身", sellingPointId: "SP-1" }],
      },
      PRODUCT_AMAZON_BULLETS_BY_PRODUCT: {
        SWM0040: [{ sellingPointId: "SP-1" }, { title: "柔软贴合", sentence: "长时间佩戴也不容易产生明显压迫感" }],
      },
    };
    const workspace = context.normalizeContentWorkspace(contentState, "SWM0040");
    assert.deepEqual(
      JSON.parse(JSON.stringify(context.splitKeywordInput("anti fog swimming goggles\nUV protection，open water swimming"))),
      ["anti fog swimming goggles", "UV protection", "open water swimming"],
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(context.parseSellingPointDrafts("清晰防雾\n柔软贴合", 12))),
      [
        { name: "清晰防雾", sentence: "清晰防雾" },
        { name: "柔软贴合", sentence: "柔软贴合" },
      ],
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(context.parseSellingPointDrafts("清晰防雾｜长时间游泳也保持视野清晰", 12))),
      [{ name: "清晰防雾", sentence: "长时间游泳也保持视野清晰" }],
    );
    assert.deepEqual(
      JSON.parse(JSON.stringify(context.moveFrameCandidate([
        { id: "one" },
        { id: "two" },
        { id: "three" },
      ], "three", "one").map((item) => item.id))),
      ["three", "one", "two"],
    );
    assert.deepEqual(JSON.parse(JSON.stringify(workspace.keywords.map((item) => item.text))), ["防雾", "泳池训练"]);
    assert.equal(workspace.amazonBullets.length, 5);
    assert.deepEqual(JSON.parse(JSON.stringify(context.resolveAmazonBullet(workspace.amazonBullets[0], workspace.points))), {
      title: "清晰防雾",
      sentence: "长时间游泳也保持视野清晰",
      linked: true,
    });
    const linkedFrame = context.normalizeFrameContentLinks({
      keywordIds: [workspace.keywords[0].id, "missing", workspace.keywords[0].id],
      sceneId: "scene-1",
    }, workspace);
    assert.deepEqual(JSON.parse(JSON.stringify(linkedFrame.keywordIds)), [workspace.keywords[0].id]);
    assert.equal(linkedFrame.sceneId, "scene-1");
    const pointLinkedFrame = context.linkSellingPointToFrame({ sellingPointId: "", copy: "旧文案" }, "SP-1");
    assert.equal(pointLinkedFrame.sellingPointId, "SP-1");
    assert.equal(pointLinkedFrame.copy, "");
    assert.equal(context.shouldStartContentEditing({
      points: [],
      keywords: [],
      scenes: [],
      amazonBullets: Array.from({ length: 5 }, () => ({ title: "", sentence: "", sellingPointId: "" })),
    }), true);
    assert.equal(context.shouldStartContentEditing(workspace), false);
    assert.equal(context.preferredFocusedFrameId("", ["A", "B", "C", "D", "E", "F"]), "B");
    assert.equal(context.preferredFocusedFrameId("E", ["A", "B", "C", "D", "E", "F"]), "E");
    assert.equal(context.activeFrameReference(library.images, "image-ref-2").id, "image-ref-2");
    assert.equal(context.activeFrameReference(library.images, "missing").id, "image-ref-1");
    const referenceGroups = context.normalizeReferenceBoardGroups([
      {
        id: "group-main",
        name: "主构图参考",
        note: "先看主体、数量与包装关系",
        images: [
          { id: "manual-wide", url: "/data/images/wide.png", name: "横向页面", source: "collected", width: 1800, height: 900 },
          { id: "manual-condition", url: "/data/images/label.png", name: "吊牌条件", source: "condition", isCondition: true, width: 900, height: 1200 },
        ],
      },
      { id: "group-other", name: "其他摆放方式", images: [{ id: "manual-square", url: "/data/images/square.png", source: "collected", width: 1000, height: 1000 }] },
    ]);
    assert.equal(context.referenceImageGridSpan(referenceGroups[0].images[0]), "wide");
    assert.equal(context.referenceImageGridSpan(referenceGroups[1].images[0]), "standard");
    assert.equal(context.referenceImageCanBeBaseline({ source: "pdf", isCondition: false }), true);
    assert.equal(context.referenceImageCanBeBaseline(referenceGroups[0].images[1]), false);
    const movedGroups = context.moveReferenceBoardImage(referenceGroups, "manual-square", "group-main");
    assert.deepEqual(JSON.parse(JSON.stringify(movedGroups.map((group) => group.images.map((item) => item.id)))), [
      ["manual-wide", "manual-condition", "manual-square"],
      [],
    ]);
    const reorderedGroups = context.moveReferenceBoardGroup(movedGroups, "group-other", "up");
    assert.deepEqual(JSON.parse(JSON.stringify(reorderedGroups.map((group) => group.id))), ["group-other", "group-main"]);
    assert.deepEqual(JSON.parse(JSON.stringify(context.referenceGroupStructure(reorderedGroups))), [
      { name: "其他摆放方式", note: "", images: [] },
      { name: "主构图参考", note: "先看主体、数量与包装关系", images: [] },
    ]);
    const combinedGroups = context.referenceBoardGroupsForFrame(referenceGroups, [library.images[0]]);
    assert.equal(combinedGroups.at(-1).locked, true);
    assert.equal(combinedGroups.at(-1).images[0].source, "pdf");
    assert.deepEqual(JSON.parse(JSON.stringify(context.filterReferenceBoardGroups(combinedGroups, "condition").map((group) => group.images.map((item) => item.id)))), [["manual-condition"]]);
    assert.equal(context.activeBaselineReference(combinedGroups.flatMap((group) => group.images), "manual-condition").id, "manual-wide");

    const stateResponse = await fetch(`${origin}/api/state`);
    assert.equal(stateResponse.status, 200);
    assert.deepEqual(await stateResponse.json(), { state: null, updatedAt: null });

    const firstStateResponse = await fetch(`${origin}/api/state`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        version: 1,
        VISUAL_REFERENCES: {
          SWM0040: [{ id: "finished-1", pages: [{ url: "/data/images/reference.png" }] }],
        },
      }),
    });
    const firstState = await firstStateResponse.json();
    assert.equal(firstStateResponse.status, 200);

    const legacySaveResponse = await fetch(`${origin}/api/state`, {
      method: "PUT",
      headers: {
        "content-type": "application/json",
        "x-ozero-state-version": firstState.updatedAt,
      },
      body: JSON.stringify({ version: 1, ITEMS: [] }),
    });
    assert.equal(legacySaveResponse.status, 200);
    const preservedState = await (await fetch(`${origin}/api/state`)).json();
    assert.equal(preservedState.state.VISUAL_REFERENCES.SWM0040[0].id, "finished-1");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});

test("图片整理测试页支持拖入用途区一次完成货号、用途和正式图库同步", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ozero-image-workbench-"));
  const { server } = createWorkbenchServer({
    host: "127.0.0.1",
    port: 0,
    dataDirectory: root,
    pagePath: new URL("../index.html", import.meta.url),
    imageWorkbenchPath: new URL("../images.html", import.meta.url),
    visualStoryboardPath: new URL("../visual-storyboard.html", import.meta.url),
  });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${origin}/images`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") || "", /^text\/html/);

    const html = await response.text();
    assert.match(html, /data-image-workbench-page/);
    assert.match(html, /<title>OZERO 图片整理测试页<\/title>/);
    assert.match(html, /id="productImageOverview"/);
    assert.match(html, /id="galleryControls"/);
    assert.match(html, /id="sections"/);
    assert.match(html, /id="uploadToggle"/);
    assert.match(html, /图片整理测试页/);
    assert.match(html, /data-image-sorter/);
    assert.match(html, /data-sorter-drop-use/);
    assert.match(html, /data-sorter-add-target/);
    assert.match(html, /data-sorter-target-form/);
    assert.match(html, /imageSorterFilter='unclassified'/);
    for (const label of ["待选", "主图", "副图", "SKU（库存单位）图", "场景图", "长图", "详情图", "其他"]) {
      assert.match(html, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    }

    const relationSource = html.match(/\/\* GALLERY_RELATION_MODEL_START \*\/([\s\S]*?)\/\* GALLERY_RELATION_MODEL_END \*\//);
    const sorterSource = html.match(/\/\* IMAGE_SORTER_MODEL_START \*\/([\s\S]*?)\/\* IMAGE_SORTER_MODEL_END \*\//);
    assert.ok(relationSource, "缺少图库关系模型");
    assert.ok(sorterSource, "缺少图片分拣模型");
    const sorterContext = vm.createContext({});
    vm.runInContext(`${relationSource[1]}\n${sorterSource[1]}`, sorterContext);
    const relations = {};
    const defaults = { "image-1": ["TD006"], "image-2": ["TD005", "TD006"] };
    const image1 = { key: "image-1" };
    const image2 = { key: "image-2" };
    const image3 = { key: "image-3" };
    const groupRows = sorterContext.imageSorterGroupRows([image1, image2, image3], {
      groups: [{ id: "auto-1", assets: [image1, image2] }],
      ungrouped: [image3],
    });

    assert.deepEqual(JSON.parse(JSON.stringify(groupRows.map((group) => [group.id, group.assets.map((asset) => asset.key)]))), [
      ["auto-1", ["image-1", "image-2"]],
      ["single:image-3", ["image-3"]],
    ]);
    assert.equal(sorterContext.assignImageSorterAssets(relations, "golf-glove", ["image-1", "image-2"], "5043", "DTL", defaults), 2);
    assert.deepEqual(JSON.parse(JSON.stringify(relations)), {
      "golf-glove": {
        "image-1": { products: ["5043"], skus: {}, role: "DTL" },
        "image-2": { products: ["5043"], skus: {}, role: "DTL" },
      },
    });
    assert.deepEqual(JSON.parse(JSON.stringify(sorterContext.imageSorterRelation(relations, "golf-glove", "image-1", ["TD006"]))), {
      products: ["5043"],
      skus: {},
      role: "DTL",
    });
    assert.equal(sorterContext.imageSorterHasClassification(relations, "golf-glove", "image-1"), true);
    assert.equal(sorterContext.imageSorterHasClassification(relations, "golf-glove", "image-3"), false);
    assert.equal(sorterContext.imageSorterFilterMatch("unclassified", sorterContext.imageSorterRelation(relations, "golf-glove", "image-1", []), true), false);
    assert.equal(sorterContext.imageSorterFilterMatch("unclassified", sorterContext.imageSorterRelation(relations, "golf-glove", "image-3", []), false), true);

    const legacyRelations = { "golf-glove": { "legacy": { products: ["TD006"], skus: {}, role: "main" } } };
    assert.equal(sorterContext.imageSorterRelation(legacyRelations, "golf-glove", "legacy", []).role, "MAIN");
    for (const role of ["pending", "MAIN", "SUB", "SKU", "SCN", "LONG", "DTL", "other"]) {
      const roleState = {};
      assert.equal(sorterContext.assignImageSorterAssets(roleState, "golf-glove", ["image-1"], "5043", role, defaults), 1);
      assert.equal(sorterContext.imageSorterRelation(roleState, "golf-glove", "image-1", []).role, role);
    }

    const sourceItems = [
      { id: 1, spu: "TD006", listingId: "L1", channel: "TB", batch: "2606", type: "MAIN", sku: "NA", seq: "01", url: "/data/images/a.jpg", filename: "a.jpg", by: "小林" },
      { id: 2, spu: "TD006", listingId: "L1", channel: "TB", batch: "2606", type: "MAIN", sku: "NA", seq: "02", url: "/data/images/b.jpg", filename: "b.jpg", by: "小林" },
    ];
    const formalAssets = [
      { key: "image-1", url: "/data/images/a.jpg", primary: sourceItems[0] },
      { key: "image-2", url: "/data/images/b.jpg", primary: sourceItems[1] },
    ];
    const synced = sorterContext.syncImageSorterFormalGallery(sourceItems, formalAssets, "golf-glove", ["image-1", "image-2"], "5043", "DTL", {
      batch: "2606",
      channel: "TB",
      listingId: "SORTER-TB",
      by: "小林",
    });
    assert.equal(synced, 2);
    assert.deepEqual(sourceItems.filter((item) => item.sorterManaged).map((item) => [item.spu, item.type, item.url]), [
      ["5043", "DTL", "/data/images/a.jpg"],
      ["5043", "DTL", "/data/images/b.jpg"],
    ]);
    assert.equal(sorterContext.syncImageSorterFormalGallery(sourceItems, formalAssets, "golf-glove", ["image-1", "image-2"], "5043", "DTL", {
      batch: "2606",
      channel: "TB",
      listingId: "SORTER-TB",
      by: "小林",
    }), 0);
    assert.equal(sourceItems.filter((item) => item.url === "/data/images/a.jpg").length, 2, "只增加图库使用记录，不复制图片文件");

    const targets = {};
    assert.deepEqual(JSON.parse(JSON.stringify(sorterContext.imageSorterTargetCodes(targets, "golf-glove", ["TD006", "TD005"], ["TD006", "TD005", "5043"]))), ["TD006", "TD005"]);
    assert.equal(sorterContext.replaceImageSorterTarget(targets, "golf-glove", 1, "5043", ["TD006", "TD005", "5043"], ["TD006", "TD005"]), true);
    assert.equal(sorterContext.addImageSorterTarget(targets, "golf-glove", "TD005", ["TD006", "TD005", "5043"], ["TD006", "TD005"]), true);
    assert.deepEqual(JSON.parse(JSON.stringify(targets["golf-glove"])), ["TD006", "5043", "TD005"]);

    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length, "图片整理测试页缺少脚本");
    assert.doesNotThrow(() => new vm.Script(scripts.at(-1)[1]));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});

test("商品链接局部演示页只展示原手册对应区块且不连接数据库", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ozero-section-demo-"));
  const { server } = createWorkbenchServer({
    host: "127.0.0.1",
    port: 0,
    dataDirectory: root,
    pagePath: new URL("../index.html", import.meta.url),
    imageWorkbenchPath: new URL("../images.html", import.meta.url),
    visualStoryboardPath: new URL("../visual-storyboard.html", import.meta.url),
    businessSectionDemoPath: new URL("../business-section-demo.html", import.meta.url),
  });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${origin}/section-demo`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") || "", /^text\/html/);

    const html = await response.text();
    assert.match(html, /<ozero-business-section[ >]/);
    const sources = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(match=>match[1]);
    assert.deepEqual(sources, ['./business-section-view.js','./business-section-behavior.js','./business-section-component.js']);
    const scripts = [];
    for(const source of sources){
      const resource=await fetch(new URL(source,`${origin}/section-demo`));
      assert.equal(resource.status,200,`${source} 必须可由演示页加载`);
      const script=await resource.text();
      assert.doesNotThrow(()=>new vm.Script(script));scripts.push(script);
    }
    assert.doesNotMatch(scripts[1], /file:\/\//i, '图库脚本必须使用工作台的图片路由');
    const imageTemplate = scripts[1].match(/const originalSrc=`([^`]+)`;/)?.[1];
    assert.ok(imageTemplate, '图库脚本应生成原图地址');
    const filename = '48c60060561445e3757ceb2ebf580dc23f1d8acc4ca6b00a61ea4112e1314e3f.jpg';
    const imageBytes = Buffer.from('gallery image fixture');
    await writeFile(path.join(root, 'images', filename), imageBytes);
    const imageUrl = vm.runInNewContext('`' + imageTemplate + '`', { filename });
    assert.equal(imageUrl, `/data/images/${filename}`);
    const image = await fetch(new URL(imageUrl, origin));
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), imageBytes);
    const context=vm.createContext({window:{}});
    vm.runInContext(scripts[0],context);
    const markup=context.window.OzeroBusinessSectionView.markup;
    assert.match(markup, /class="demo-product"><b>[^<]+<\/b><span>[^<]+<\/span>/, '演示应提供有货号和名称的产品示例');
    assert.match(markup, /商品链接/);
    assert.match(markup, /成本与市场/);
    assert.match(markup, /同行链接/);
    assert.equal((markup.match(/data-demo-listing=/g) || []).length, 3);
    assert.equal((markup.match(/data-demo-competitor=/g) || []).length, 2);
    assert.equal((markup.match(/data-entry-editor>/g) || []).length, 5);
    assert.doesNotMatch(markup, /产品功能与卖点/);
    assert.doesNotMatch(markup, /id="manualProfile"/);
    for(const source of [html,...scripts]){
      assert.doesNotMatch(source, /\/api\//);
      assert.doesNotMatch(source, /fetch\s*\(/);
      assert.doesNotMatch(source, /localStorage/);
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});

test("产品手册只升级指定商业与主图区并保留原资料和图片归属", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const componentSource = await readFile(new URL("../business-section-component.js", import.meta.url), "utf8");
  const model = html.match(/\/\* BUSINESS_SECTION_UPGRADE_MODEL_START \*\/([\s\S]*?)\/\* BUSINESS_SECTION_UPGRADE_MODEL_END \*\//);
  assert.ok(model, "缺少正式页面商业与主图区的数据适配模型");

  const context = vm.createContext({});
  vm.runInContext(model[1], context);
  const items = [{
    id: 1,
    assetId: "hash-a",
    url: "/data/images/hash-a.jpg",
    spu: "TD006",
    listingId: "TM-A",
    batch: "2606",
    type: "MAIN",
    sku: "NA",
    seq: "01",
    filename: "女款主图.jpg",
  }];
  const relations = {
    golf: {
      "asset:hash-a": { products: ["TD006"], skus: {}, role: "MAIN" },
    },
  };

  const library = context.manualBusinessLibraryModel(items, relations, "golf", ["TD006"]);
  assert.equal(library.length, 1, "已经绑定商品链接的图片仍应出现在全部图库");
  assert.deepEqual(JSON.parse(JSON.stringify(library[0].listingIds)), ["TM-A"]);
  assert.deepEqual(JSON.parse(JSON.stringify(library[0].productCodes)), ["TD006"]);

  const duplicate = context.registerManualImageUsage(items, {
    id: 2,
    spu: "TD006",
    listingId: "TM-A",
    batch: "2606",
    type: "MAIN",
    sku: "NA",
  }, { id: "hash-a", url: "/data/images/hash-a.jpg", bytes: 1024 });
  assert.deepEqual(JSON.parse(JSON.stringify(duplicate)), { added: false, duplicate: true, reused: true, itemId: 1 });
  assert.equal(items.length, 1, "同一链接同一位置不得重复建立图片记录");

  const reused = context.registerManualImageUsage(items, {
    id: 3,
    spu: "TD005-B",
    listingId: "TM-B",
    batch: "2606",
    type: "MAIN",
    sku: "NA",
  }, { id: "hash-a", url: "/data/images/hash-a.jpg", bytes: 1024 });
  assert.equal(reused.added, true);
  assert.equal(reused.reused, true, "同一原图可复用到其他产品或链接");
  assert.equal(items.length, 2);
  assert.equal(items[0].spu, "TD006", "原有女款图片归属不得被新图库初始化覆盖");

  const preserved = context.manualBusinessPresetModel([], []);
  assert.equal(preserved.listings.length, 3, "正式数据为空时也必须保留原版三个商品链接位置");
  assert.deepEqual(
    JSON.parse(JSON.stringify(preserved.listings.map(row => [row.channel, row.name, row.preset]))),
    [["TB", "天猫旗舰店", true], ["TB", "淘宝分销链接", true], ["AMZ", "亚马逊美国站主链接", true]],
  );
  assert.equal(preserved.competitors.length, 2, "正式数据为空时也必须保留原版两个同行位置");
  const filled = context.manualBusinessPresetModel([
    { id: "L1", channel: "TB", name: "现有天猫链接", price: "139", url: "https://example.com/item" },
  ], [{ id: "B1", name: "现有同行", price: "129", url: "https://example.com/peer" }]);
  assert.equal(filled.listings.length, 3, "已有数据只能填入原版位置，不能改变原版结构比例");
  assert.equal(filled.listings[0].id, "L1");
  assert.equal(filled.listings[1].preset, true);
  assert.equal(filled.competitors.length, 2);
  assert.equal(filled.competitors[0].id, "B1");

  assert.match(html, /<ozero-business-section\b[^>]*id="businessSectionModule"/, "正式页必须挂载与演示页相同的业务组件");
  assert.doesNotMatch(html, /<iframe\b[^>]*id="businessSectionFrame"/, "直接组件不应恢复为嵌套网页");
  let Component;
  const componentContext=vm.createContext({
    window:{OzeroBusinessSectionView:{},mountOzeroBusinessSectionBehavior:()=>{}},
    HTMLElement:class {attachShadow(){this.shadowRoot={};}},
    customElements:{get:()=>undefined,define:(_name,type)=>{Component=type;}},
  });
  vm.runInContext(componentSource,componentContext);
  const component=new Component(),snapshot={spu:'TD006',assets:[],listings:filled.listings},applied=[],events={};
  assert.equal(component.applyData(snapshot),false,'组件未就绪时应缓存正式资料');
  assert.equal(component._pendingData,snapshot);
  component._applyWorkbenchData=data=>applied.push(data);
  assert.equal(component.applyData(snapshot),true);
  assert.equal(applied.at(-1),snapshot);
  component.dataset={};component.addEventListener=(name,callback)=>{assert.equal(events[name],undefined,'同步不得重复绑定事件');events[name]=callback;};
  let changed,imports=0;
  const bridgeContext=vm.createContext({
    $:selector=>selector==='#businessSectionModule'?component:null,
    businessSectionSnapshot:()=>snapshot,applyBusinessSectionComponentChange:data=>{changed=data;},
    classifyLibraryImages:()=>{},window:{OzeroGalleryWorkspace:{openImport:()=>imports++}},console,
  });
  vm.runInContext(pageFunction(html,'syncBusinessSectionComponent'),bridgeContext);
  bridgeContext.syncBusinessSectionComponent();bridgeContext.syncBusinessSectionComponent();
  assert.equal(applied.at(-1),snapshot,'正式状态应传入组件');
  events['ozero-ready']();events['ozero-change']({detail:snapshot});events['ozero-import']();
  assert.equal(changed,snapshot,'组件编辑应回传正式状态');assert.equal(imports,1);

  assert.match(html, /id="manualSelling"/, "原有卖点区必须保留");
  assert.match(html, /renderManualEvidence/, "原有检测资料必须保留");
  assert.match(html, /sharedSections/, "原有副图、场景图和详情图流程必须保留");

  const tmallBoardRenderer = pageFunction(html,'renderTmallBoard');
  const galleryContext = vm.createContext({
    safe: (value) => String(value),
    el: (_tag, className) => ({
      className,
      innerHTML: "",
      children: [],
      dataset: {},
      appendChild(child) { this.children.push(child); },
      append(child) { this.children.push(child); },
      insertAdjacentHTML(_position, markup) { this.innerHTML += markup; },
      querySelector() { return {}; },
    }),
    renderWhiteGalleryRow:()=>({}),
    window:{},
  });
  vm.runInContext(tmallBoardRenderer, galleryContext);
  const emptyProductBoard = galleryContext.renderTmallBoard({
    links: [],
    platformName: "天猫",
    channel: "TB",
    linkSections: [],
    sharedSections: [],
    imageLinks: [],
    imageListingId: '',
  });
  assert.equal(emptyProductBoard.children.length, 1, "没有商品链接时也必须继续显示共用图片模块");
  assert.match(emptyProductBoard.children[0].className, /shared-gallery-wrap/, "副图、场景图、库存单位图和详情图的共用模块不得消失");

  const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length, "产品手册缺少脚本");
  assert.doesNotThrow(() => new vm.Script(scripts.at(-1)[1]));
});

test("新产品保持空白卖点，图片页十二条示例可独立替换且不覆盖已有卖点", async () => {
  for (const page of ["../index.html", "../images.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const model = html.match(/\/\* SELLING_POINT_TEMPLATE_MODEL_START \*\/([\s\S]*?)\/\* SELLING_POINT_TEMPLATE_MODEL_END \*\//);
    const initializer = pageFunction(html,'initializeProductDraft');
    assert.ok(model, `${page} 缺少卖点示例模型`);

    const template = Array.from({ length: 12 }, (_, index) => ({
      id: `TD006-${index + 1}`,
      metric: index === 0 ? "约 32%" : `数字 ${index + 1}`,
      title: index === 0 ? "静摩擦——省力" : `卖点 ${index + 1}`,
      result: index === 0 ? "下场18洞，多拿5分" : `结果 ${index + 1}`,
      fact: index === 0 ? "静摩擦设计" : `事实 ${index + 1}`,
    }));
    const context = vm.createContext({
      PRODUCT_BATCHES: {},
      PRODUCT_TASKS: {},
      PRODUCT_SELLING_POINTS: {
        TD006: template,
        OWN001: [{ id: "own", title: "自己的卖点" }],
        LEGACY001: [{ id: "legacy", title: "示例待修改：核心功能" }],
      },
      PRODMAT: {},
      PTEST: {},
      PSELL: {},
      cur: { batch: "2606" },
      currentUser: "小林",
      structuredClone,
      knowledgeSpu:code=>code,
    });
    const intake = page === '../index.html' ? ['intakeBatch','intakeManual','sellingPointsOf','manualSellingPointsOf'].map(name=>pageFunction(html,name)).join('\n') : '';
    vm.runInContext(`${model[1]}\n${intake}\n${initializer}`, context);

    const own = context.sellingPointExampleModel(context.PRODUCT_SELLING_POINTS, "OWN001");
    assert.equal(own.isExample, false);
    assert.equal(own.points[0].title, "自己的卖点");
    assert.equal(context.sellingPointExampleModel(context.PRODUCT_SELLING_POINTS, "LEGACY001").points.length, 12);

    context.initializeProductDraft({ code: "NEW001", parentCode: "" });
    assert.equal(context.PRODUCT_SELLING_POINTS.NEW001.length,0,'创建产品不得把示例写成真实卖点');
    assert.equal(context.PRODUCT_SELLING_POINTS.OWN001[0].title,'自己的卖点');
    if(page === '../index.html')assert.equal(context.manualSellingPointsOf('NEW001').length,0,'空白资料模式应显示当前产品自己的卖点');
    const example = context.sellingPointExampleModel(context.PRODUCT_SELLING_POINTS, "NEW001");
    assert.equal(example.isExample, true);
    assert.equal(example.points.length, 12);
    assert.deepEqual(
      JSON.parse(JSON.stringify(example.points[0])),
      {
        id: "SP-NEW001-TD006-1",
        metric: "约 32%",
        title: "静摩擦——省力",
        result: "下场18洞，多拿5分",
        fact: "静摩擦设计",
        exampleSource: "TD006",
        examplePending: true,
      },
    );
    example.points[0].title = "只改示例视图";
    assert.equal(template[0].title, "静摩擦——省力");

    const editable = context.materializeSellingPointExample(context.PRODUCT_SELLING_POINTS, "NEW001");
    editable[0].title = "当前产品自己的卖点";
    editable[0].examplePending = false;
    assert.equal(context.PRODUCT_SELLING_POINTS.NEW001[0].title, "当前产品自己的卖点");
    assert.equal(context.PRODUCT_SELLING_POINTS.TD006[0].title, "静摩擦——省力");

    const scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length, `${page} 缺少脚本`);
    assert.doesNotThrow(() => new vm.Script(scripts.at(-1)[1]));
  }
});

test("人工智能整理结果可一次写入当前产品且错误格式不会覆盖原卖点", async () => {
  for (const page of ["../index.html", "../images.html"]) {
    const html = await readFile(new URL(page, import.meta.url), "utf8");
    const model = html.match(/\/\* SELLING_POINT_AI_IMPORT_MODEL_START \*\/([\s\S]*?)\/\* SELLING_POINT_AI_IMPORT_MODEL_END \*\//);
    assert.ok(model, `${page} 缺少人工智能卖点导入模型`);

    const context = vm.createContext({});
    vm.runInContext(model[1], context);
    const store = {
      TD005: [{ id: "old", title: "原有卖点", metric: "", result: "", fact: "", evidence: "" }],
      TD006: [{ id: "template", title: "模板卖点" }],
    };
    const raw = `\`\`\`json
[
  {
    "关键数字": "2300次",
    "卖点标题": "耐磨掌面",
    "用户结果": "每天搬货，长期使用也不容易磨穿",
    "功能事实": "掌面完成2300次摩擦测试",
    "证据来源": "检测报告A"
  },
  {
    "关键数字": "文件未提供",
    "卖点标题": "贴合握持",
    "用户结果": "握杆时手掌不易堆料",
    "功能事实": "掌面采用分片剪裁结构",
    "证据来源": "产品结构资料"
  }
]
\`\`\``;

    const imported = context.applySellingPointAiImport(store, "TD005", raw);
    assert.equal(imported.ok, true);
    assert.equal(imported.points.length, 2);
    assert.deepEqual(JSON.parse(JSON.stringify(store.TD005[0])), {
      id: "SP-TD005-AI-1",
      metric: "2300次",
      title: "耐磨掌面",
      result: "每天搬货，长期使用也不容易磨穿",
      fact: "掌面完成2300次摩擦测试",
      evidence: "检测报告A",
    });
    assert.equal(store.TD006[0].title, "模板卖点");

    const beforeInvalid = JSON.stringify(store.TD005);
    const invalid = context.applySellingPointAiImport(store, "TD005", '[{"卖点标题":"缺少其他字段"}]');
    assert.equal(invalid.ok, false);
    assert.equal(JSON.stringify(store.TD005), beforeInvalid);
  }
});

test("当前产品可以一次下载货号文件夹内的全部检测报告且不混入其他货号", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "ozero-product-reports-"));
  const sourceRoot = path.join(root, "source");
  const product8008 = path.join(sourceRoot, "8008");
  const product8007 = path.join(sourceRoot, "8007");
  const catalogPath = path.join(root, "catalog.json");
  await mkdir(product8008, { recursive: true });
  await mkdir(product8007, { recursive: true });
  await writeFile(path.join(product8008, "8008-保暖测试.PDF"), "warmth");
  await writeFile(path.join(product8008, "8008-材料证书.pdf"), "material");
  await writeFile(path.join(product8008, "说明.txt"), "not a report");
  await writeFile(path.join(product8007, "8007-检测报告.pdf"), "other product");
  await writeFile(catalogPath, JSON.stringify({
    reports: [
      {
        id: "报告-8008",
        title: "8008保暖测试",
        products: [{ code: "8008", productName: "冬季保暖手套" }],
        originalPaths: [path.join(product8008, "8008-保暖测试.PDF")],
        items: [],
      },
      {
        id: "报告-8007",
        title: "8007检测报告",
        products: [{ code: "8007", productName: "鹿皮手套" }],
        originalPaths: [path.join(product8007, "8007-检测报告.pdf")],
        items: [],
      },
    ],
  }));

  const { server } = createWorkbenchServer({
    host: "127.0.0.1",
    port: 0,
    dataDirectory: root,
    pagePath: new URL("../index.html", import.meta.url),
    catalogPath,
  });

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${origin}/api/product-reports?spu=8008`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-ozero-report-count"), "2");
    assert.match(response.headers.get("content-type") || "", /^application\/zip/);
    assert.deepEqual(listZipEntryNames(Buffer.from(await response.arrayBuffer())), [
      "reports/8008-保暖测试.PDF",
      "reports/8008-材料证书.pdf",
    ]);

    const html = await (await fetch(origin)).text();
    assert.match(html, /data-download-product-reports/);
    assert.match(html, /\/api\/product-reports\?spu=/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});

test("有明确分层或部位结构的检测报告会进入对应产品手册", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const structureSource = html.match(/const PRODUCT_REPORT_STRUCTURES=(\{.*?\});/s)?.[1] || "{}";
  const structures = JSON.parse(structureSource);

  assert.match(html, /const PRODUCT_REPORT_STRUCTURES=/);
  assert.match(html, /"8007"[^;]+150克手背[^;]+150克内里[^;]+100克中层[^;]+2毫米泡棉/s);
  assert.match(html, /"8008"[^;]+150克手背[^;]+150克内里[^;]+150克中间保温层[^;]+针织袖口/s);
  assert.match(html, /"1017"[^;]+新雪丽保温层/s);
  assert.match(html, /"9032"[^;]+聚酯保温层[^;]+针织袖口/s);
  assert.doesNotMatch(structureSource, /Whole glove|Palm/);
  assert.match(html, /"8007"[^;]+"summary":"三处保温＋2毫米泡棉"/s);
  assert.match(html, /"8008"[^;]+"summary":"三处均为150克＋针织袖口"/s);
  const structureSummaries = {
    "1017": "长筒连指＋新雪丽保温",
    "1019": "长筒五指＋新雪丽保温",
    "2008": "牛皮外层＋聚酯保温",
    "8007": "三处保温＋2毫米泡棉",
    "8008": "三处均为150克＋针织袖口",
    "9032": "抓绒外层＋聚酯保温",
    "9042": "半指结构＋连指翻盖",
    "9058": "聚酯抓绒＋触屏指位",
  };
  for (const [productCode, summary] of Object.entries(structureSummaries)) {
    assert.match(html, new RegExp(`"${productCode}"[^;]+"summary":"${summary}"`, "s"));
  }
  const expectedProductCodes = [
    "0001", "0002", "0002R-3", "0039", "1005", "1008", "1017", "1019",
    "2008", "2413", "2415", "2416", "5035", "7007", "8007", "8008",
    "8009", "9002", "9013", "9015", "9022", "9032", "9042", "9049", "9058",
  ];
  assert.deepEqual(Object.keys(structures).sort(), expectedProductCodes.sort());
  assert.equal(structures["1017B"], undefined);
  assert.equal(structures["1017"].length, 2);
  assert.equal(structures["2415"][0].reportId, "编号:D180406426_3");
  assert.equal(structures["2416"][0].reportId, "编号:D180406426_3");
  assert.doesNotMatch(JSON.stringify(structures["2415"]), /D210304047_1/);
  assert.doesNotMatch(JSON.stringify(structures["2416"]), /D210304047_1/);
  assert.equal(structures["8007"][0].level, "完整分层");
  assert.equal(structures["1005"][0].level, "多个明确部位");
  assert.ok(Object.values(structures).flat().every((record) => record.level));
  assert.match(html, /report-structure-layer"><span>\$\{safe\(match\[2\]\)\}<\/span><strong>\$\{safe\(match\[1\]\)\}/);
  assert.match(html, /report-structure-level/);
  assert.match(html, /record\.level/);
  assert.doesNotMatch(html, /报告记录的产品结构|产品证书记录的保温结构/);
  assert.match(html, /record\.sourceLabel\|\|'检测报告'/);

  const materialPosition = html.indexOf('<div class="snapshot-material">');
  const structurePosition = html.indexOf('${renderProductReportStructure(cur.spu)}');
  const evidencePosition = html.indexOf('${renderManualEvidence(cur.spu)}');
  assert.ok(materialPosition < structurePosition && structurePosition < evidencePosition);
});

test("TD005 已关联的超纤检测结果会生成结论图并保留待核对提示", async () => {
  const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const extractAssignedJson = (name) => {
    const marker = `const ${name}=`;
    const start = html.indexOf(marker) + marker.length;
    assert.ok(start >= marker.length, `缺少 ${name}`);
    let depth = 0;
    let quote = "";
    let escaped = false;
    for (let index = start; index < html.length; index += 1) {
      const char = html[index];
      if (quote) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === quote) quote = "";
        continue;
      }
      if (char === '"' || char === "'") {
        quote = char;
        continue;
      }
      if (char === "{" || char === "[") depth += 1;
      if (char === "}" || char === "]") {
        depth -= 1;
        if (depth === 0) return JSON.parse(html.slice(start, index + 1));
      }
    }
    throw new Error(`${name} 数据不完整`);
  };

  const rendererStart = html.indexOf("function autoEvidenceItems(");
  const rendererEnd = html.indexOf("function renderAutoResearchEvidence(", rendererStart);
  assert.ok(rendererStart > 0 && rendererEnd > rendererStart, "缺少自动检测结论渲染函数");
  const context = vm.createContext({
    AUTO_TEST_REPORTS: extractAssignedJson("AUTO_TEST_REPORTS"),
    AUTO_PRODUCT_MANUALS: extractAssignedJson("AUTO_PRODUCT_MANUALS"),
    encodeURIComponent,
    safe: (value) => String(value ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;"),
  });
  vm.runInContext(`
    function knowledgeSpu(spu){ return spu; }
    function autoManualOf(spu){ return AUTO_PRODUCT_MANUALS[knowledgeSpu(spu)] || null; }
    function autoReportsOf(spu){
      const manual = autoManualOf(spu);
      return manual ? (manual.reportIds || []).map(id => AUTO_TEST_REPORTS[id]).filter(Boolean) : [];
    }
    ${html.slice(rendererStart, rendererEnd)}
  `, context);

  const markup = vm.runInContext("renderAutoManualEvidence('TD005')", context);
  assert.doesNotMatch(markup, /主页暂不生成检测卡/);
  assert.match(markup, /检测结论图已生成/);
  assert.match(markup, /结果待核对/);
  assert.equal((markup.match(/data-auto-report=/g) || []).length, 3);
});
