import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import { createWorkbenchServer } from '../server.mjs';

const chromePath = process.env.OZERO_TEST_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const demoPath = fileURLToPath(new URL('../business-section-demo.html', import.meta.url));
const componentPath = fileURLToPath(new URL('../business-section-component.js', import.meta.url));
const viewPath = fileURLToPath(new URL('../business-section-view.js', import.meta.url));

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

test('产品图库沿用已确认的大卡片与可读字号', async () => {
  const html = await readFile(viewPath, 'utf8');

  assert.match(html, /\.asset-grid\{[^}]*minmax\(min\(280px,100%\),1fr\)/);
  assert.match(html, /\.asset-card-copy b\{[^}]*font-size:13px/);
  assert.match(html, /\.asset-card-copy>span\{[^}]*font-size:10px/);
  assert.match(html, /\.asset-metric strong\{[^}]*font-size:14px/);
});

test('正式页直接挂载同一业务组件且大图使用浏览器视口', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'ozero-business-component-'));
  const { server } = createWorkbenchServer({
    host: '127.0.0.1',
    port: 0,
    dataDirectory: root,
    pagePath: new URL('../index.html', import.meta.url),
    businessSectionDemoPath: new URL('../business-section-demo.html', import.meta.url),
  });
  const profilePath = await mkdtemp(path.join(tmpdir(), 'ozero-business-component-browser-'));
  let browser;

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    browser = spawn(chromePath, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${profilePath}`,
      'about:blank',
    ], { stdio: 'ignore' });

    const port = await waitForDebugPort(profilePath);
    const socket = await connectToPage(port, origin);
    const send = createProtocol(socket);
    await send('Runtime.enable');
    await delay(900);

    const result = await send('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        const host = document.querySelector('#businessSectionModule');
        const root = host?.shadowRoot;
        const iframeCount = document.querySelectorAll('#manualBusinessUpgrade iframe').length;
        const firstCard = root?.querySelector('[data-asset-card] .asset-card-visual');
        firstCard?.click();
        await new Promise(resolve => setTimeout(resolve, 80));
        const lightbox = root?.querySelector('[data-asset-lightbox]')
          || document.querySelector('[data-asset-lightbox]');
        const lightboxRect = lightbox?.getBoundingClientRect();
        const panel = lightbox?.querySelector('.asset-lightbox-panel')?.getBoundingClientRect();
        const details = lightbox?.querySelector('[data-lightbox-details]');
        const detailsRect = details?.getBoundingClientRect();
        const detailsContained = Boolean(detailsRect) && [...(details?.children || [])].every(child => {
          const rect = child.getBoundingClientRect();
          return rect.left >= detailsRect.left - 1 && rect.right <= detailsRect.right + 1;
        });
        return {
          componentReady: Boolean(host?.applyData && root && firstCard),
          iframeCount,
          lightboxOpened: Boolean(lightbox && !lightbox.hidden),
          viewportBound: Boolean(panel) && Math.abs(panel.top) < 2 && panel.height >= window.innerHeight - 2,
          detailsContained,
          geometry: {
            viewportHeight: window.innerHeight,
            lightboxTop: lightboxRect?.top ?? null,
            lightboxHeight: lightboxRect?.height ?? null,
            panelTop: panel?.top ?? null,
            panelHeight: panel?.height ?? null,
            dialogOpen: Boolean(lightbox?.open),
          },
        };
      })()`,
    });

    const { geometry, ...acceptance } = result.result.value;
    assert.deepEqual(acceptance, {
      componentReady: true,
      iframeCount: 0,
      lightboxOpened: true,
      viewportBound: true,
      detailsContained: true,
    }, JSON.stringify(geometry));
    socket.close();
  } finally {
    if (browser && browser.exitCode === null) {
      browser.kill();
      await once(browser, 'exit');
    }
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(profilePath, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

test('卖点位于商品链接上方且产品关系通过按钮建立并保存', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'ozero-product-relation-'));
  const { server } = createWorkbenchServer({
    host: '127.0.0.1',
    port: 0,
    dataDirectory: root,
    pagePath: new URL('../index.html', import.meta.url),
    businessSectionDemoPath: new URL('../business-section-demo.html', import.meta.url),
  });
  const profilePath = await mkdtemp(path.join(tmpdir(), 'ozero-product-relation-browser-'));
  let browser;

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const origin = `http://127.0.0.1:${server.address().port}`;
    browser = spawn(chromePath, [
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${profilePath}`,
      'about:blank',
    ], { stdio: 'ignore' });

    const port = await waitForDebugPort(profilePath);
    const socket = await connectToPage(port, origin);
    const send = createProtocol(socket);
    await send('Runtime.enable');
    await delay(900);

    const result = await send('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        categoryOverviewOpen = false;
        cur.spu = 'TD005';
        render();
        await new Promise(resolve => setTimeout(resolve, 100));
        const selling = document.querySelector('#manualSelling');
        const business = document.querySelector('#manualBusinessUpgrade');
        const sellingBeforeLinks = Boolean(selling && business && (selling.compareDocumentPosition(business) & Node.DOCUMENT_POSITION_FOLLOWING));
        const host = document.querySelector('#businessSectionModule');
        const root = host.shadowRoot;
        const add = root.querySelector('[data-add-product-relation]');
        add?.click();
        const buttonDrivenFlow = Boolean(root.querySelector('[data-relationship-kind="base"]')) && !root.querySelector('.relationship-manager table');
        root.querySelector('[data-relationship-kind="variant"]')?.click();
        root.querySelector('[data-relationship-parent="TD005"]')?.click();
        root.querySelector('[data-relationship-color="灰色"]')?.click();
        const preview = root.querySelector('[data-relationship-preview]')?.textContent || '';
        root.querySelector('[data-confirm-product-relation]')?.click();
        await new Promise(resolve => setTimeout(resolve, 750));
        const relationState = window.ozeroBusinessBridge.snapshot();
        const variantVisible = relationState.relationshipTree
          .flatMap(series => series.products)
          .flatMap(product => product.variants || [])
          .some(variant => variant.code === 'TD005-GY');
        const saved = await fetch('/api/state', { cache: 'no-store' }).then(response => response.json());
        return {
          sellingBeforeLinks,
          moduleButtonPresent: Boolean(add),
          buttonDrivenFlow,
          previewGenerated: preview.includes('TD005-GY'),
          variantVisible,
          variantSaved: saved.state?.PRODUCT_VARIANTS?.['TD005-GY']?.parentCode === 'TD005',
        };
      })()`,
    });

    assert.deepEqual(result.result.value, {
      sellingBeforeLinks: true,
      moduleButtonPresent: true,
      buttonDrivenFlow: true,
      previewGenerated: true,
      variantVisible: true,
      variantSaved: true,
    });
    socket.close();
  } finally {
    if (browser && browser.exitCode === null) {
      browser.kill();
      await once(browser, 'exit');
    }
    if (server.listening) await new Promise(resolve => server.close(resolve));
    await rm(profilePath, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

async function waitForDebugPort(profilePath) {
  const markerPath = path.join(profilePath, 'DevToolsActivePort');
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const [port] = (await readFile(markerPath, 'utf8')).trim().split(/\r?\n/);
      if (port) return port;
    } catch {}
    await delay(50);
  }
  throw new Error('浏览器调试端口没有按时出现');
}

async function connectToPage(port, url) {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  if (!response.ok) throw new Error(`无法建立测试页面：${response.status}`);
  const target = await response.json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  return socket;
}

function createProtocol(socket) {
  let nextId = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message));
    else resolve(message.result);
  });
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
}

test('商品链接管理与原主图模板完整联动', async () => {
  const profilePath = await mkdtemp(path.join(tmpdir(), 'ozero-business-demo-'));
  const browser = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profilePath}`,
    'about:blank',
  ], { stdio: 'ignore' });

  try {
    const port = await waitForDebugPort(profilePath);
    const socket = await connectToPage(port, pathToFileURL(demoPath).href);
    const send = createProtocol(socket);
    await send('Runtime.enable');
    await delay(250);

    const result = await send('Runtime.evaluate', {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        const count = selector => document.querySelectorAll(selector).length;
        const first = document.querySelector('[data-demo-listing]');
        first.querySelector('[name="price"]').value = '139';
        first.querySelector('[name="url"]').value = 'https://example.com/td006-a';
        first.querySelector('[data-save]').click();

        const openButton = first.querySelector('[data-open-link]');
        const firstStrip = document.querySelector('.gallery-strip');
        firstStrip.scrollLeft = 0;
        firstStrip.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: 500 }));
        firstStrip.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse', buttons: 1, clientX: 280 }));
        firstStrip.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, clientX: 280 }));
        const scopeBoard = document.querySelector('[data-scope-board]');
        const scopeBoardPersistent = Boolean(scopeBoard) && !scopeBoard.hidden && !document.querySelector('[data-scope-trigger]');
        const scopeNodeCount = count('[data-product-scope]');
        const td005Family = document.querySelector('[data-product-family="td005"]');
        const td005VariantCodes = [...(td005Family?.querySelectorAll('[data-variant-code]') || [])].map(item => item.dataset.variantCode);
        const blackVariant = document.querySelector('[data-product-scope="td005-b"]');
        blackVariant?.click();
        const scopeChangedToTd005Black = Boolean(blackVariant) &&
          document.querySelector('[data-scope-current]')?.textContent.includes('TD005-B · 黑色超纤手套') &&
          document.querySelector('[data-asset-grid]').textContent.includes('TD005-B · 黑色超纤手套');
        const parentHighlightsActiveVariant = td005Family?.classList.contains('contains-active') || false;
        const scopeBoardStayedVisible = Boolean(scopeBoard) && !scopeBoard.hidden;
        document.querySelector('[data-product-scope="current"]').click();
        const scopeReturnedToCurrent = document.querySelector('[data-scope-current]')?.textContent.includes('TD006 · 高尔夫羊皮手套') &&
          count('[data-asset-card]') === 40;
        const visibleAssetCards = [...document.querySelectorAll('[data-asset-card]')];
        const libraryGrid = document.querySelector('[data-asset-grid]');
        const similarityGroups = new Map();
        visibleAssetCards.forEach(card => {
          const key = card.dataset.similarityGroup || '';
          if (!similarityGroups.has(key)) similarityGroups.set(key, []);
          similarityGroups.get(key).push(card);
        });
        const groupSizes = [...similarityGroups.values()].map(cards => cards.length);
        const productTones = new Map();
        visibleAssetCards.forEach(card => {
          const key = card.dataset.productScope || '';
          if (!productTones.has(key)) productTones.set(key, new Set());
          productTones.get(key).add(getComputedStyle(card).backgroundColor);
        });
        const firstLibraryCard = visibleAssetCards[0];
        const firstLibraryId = firstLibraryCard.dataset.assetId;
        firstLibraryCard.querySelector('.asset-card-visual').click();
        const lightbox = document.querySelector('[data-asset-lightbox]');
        const lightboxOpened = !lightbox.hidden && lightbox.dataset.currentAsset === firstLibraryId;
        const lightboxTitle = lightbox.querySelector('[data-lightbox-title]')?.textContent.trim() || '';
        const fullSizeVariant = lightbox.querySelector('[data-lightbox-image]')?.dataset.imageVariant || '';
        const lightboxStage = lightbox.querySelector('[data-lightbox-stage]');
        const lightboxImage = lightbox.querySelector('[data-lightbox-image]');
        const lightboxPanelRect = lightbox.querySelector('.asset-lightbox-panel').getBoundingClientRect();
        const initialStageRect = lightboxStage.getBoundingClientRect();
        const lightboxFilmstrip = lightbox.querySelector('[data-lightbox-filmstrip]');
        const lightboxDetails = lightbox.querySelector('[data-lightbox-details]');
        const lightboxThumbTrack = lightbox.querySelector('[data-lightbox-thumbs]');
        const filmstripRect = lightboxFilmstrip?.getBoundingClientRect();
        const detailsRect = lightboxDetails?.getBoundingClientRect();
        const threeColumnViewer = Boolean(filmstripRect && detailsRect) &&
          filmstripRect.right <= initialStageRect.left + 1 &&
          detailsRect.left >= initialStageRect.right - 1;
        const thumbColumns = getComputedStyle(lightboxThumbTrack || lightboxFilmstrip).gridTemplateColumns.split(' ').filter(Boolean).length;
        const multiColumnThumbLibrary = Boolean(filmstripRect) &&
          filmstripRect.height >= window.innerHeight - 2 &&
          filmstripRect.width >= 180 && filmstripRect.width <= 380 &&
          thumbColumns >= 2;
        const detailsOnRight = Boolean(detailsRect) &&
          detailsRect.right >= window.innerWidth - 2 &&
          lightboxDetails.contains(lightbox.querySelector('[data-lightbox-ctr]')) &&
          lightboxDetails.contains(lightbox.querySelector('[data-lightbox-select]'));
        const statusRemovedFromViewer =
          !lightbox.querySelector('[data-lightbox-state]') &&
          !lightboxDetails.textContent.includes('图片状态');
        const ctrElement = lightbox.querySelector('[data-lightbox-ctr]');
        const editorialInformationHierarchy = Boolean(ctrElement) && Number.parseFloat(getComputedStyle(ctrElement).fontSize) >= 36;
        const lightboxInformationUsesRealFields =
          ctrElement?.textContent.trim() === '3.73%' &&
          lightbox.querySelector('[data-lightbox-impressions]')?.textContent.trim() === '2,777' &&
          lightbox.querySelector('[data-lightbox-time]')?.textContent.includes('系统导入') &&
          lightbox.querySelector('[data-lightbox-usage]')?.textContent.trim() === '尚未分配' &&
          lightbox.querySelector('[data-lightbox-note]')?.textContent.trim() === '2606 批次素材';
        const mainImageHasNoBottomObstruction = initialStageRect.height >= window.innerHeight - 2;
        const viewerUsesFullWindow = lightboxPanelRect.width >= window.innerWidth - 2 && lightboxPanelRect.height >= window.innerHeight - 2;
        const lightboxAllGallery = /\\/\\s*40$/.test(lightbox.querySelector('[data-lightbox-count]')?.textContent.trim() || '');
        const lightboxThumbs = [...lightbox.querySelectorAll('[data-lightbox-thumb]')];
        const lightboxThumbCount = lightboxThumbs.length;
        const activeThumbMatches = lightbox.querySelector('[data-lightbox-thumb][aria-current="true"]')?.dataset.lightboxThumb === firstLibraryId;
        lightboxThumbTrack.scrollTop = 0;
        lightboxThumbTrack.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 12, pointerType: 'mouse', button: 0, clientY: 420 }));
        lightboxThumbTrack.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 12, pointerType: 'mouse', buttons: 1, clientY: 160 }));
        lightboxThumbTrack.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 12, pointerType: 'mouse', button: 0, clientY: 160 }));
        const thumbnailRailGrabScrollsVertically = lightboxThumbTrack.scrollTop > 0;
        const filmstripToggle = lightbox.querySelector('[data-lightbox-filmstrip-toggle]');
        filmstripToggle?.click();
        const filmstripCanCollapse = lightbox.dataset.filmstripCollapsed === 'true';
        filmstripToggle?.click();
        const farThumb = lightbox.querySelector('[data-lightbox-thumb="asset-30"]');
        farThumb?.click();
        const filmstripJumpsAcrossGallery = lightbox.dataset.currentAsset === 'asset-30' && /31\\s*\\/\\s*40/.test(lightbox.querySelector('[data-lightbox-count]')?.textContent || '');
        lightbox.querySelector('[data-lightbox-thumb="' + firstLibraryId + '"]')?.click();
        lightbox.querySelector('[data-lightbox-complete]').click();
        const stageRect = lightboxStage.getBoundingClientRect();
        const completeImageRect = lightboxImage.getBoundingClientRect();
        const completeImageMode = lightboxStage.dataset.zoomMode === 'fit';
        const completeImageVisible =
          completeImageRect.left >= stageRect.left && completeImageRect.right <= stageRect.right &&
          completeImageRect.top >= stageRect.top && completeImageRect.bottom <= stageRect.bottom;
        for (let step = 0; step < 20; step += 1) lightbox.querySelector('[data-lightbox-zoom-in]').click();
        const lightboxZoomed = Number(lightboxStage.dataset.zoom) >= 8;
        lightboxImage.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9, pointerType: 'mouse', button: 0, clientX: 300, clientY: 240 }));
        lightboxImage.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 9, pointerType: 'mouse', buttons: 1, clientX: 350, clientY: 275 }));
        lightboxImage.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 9, pointerType: 'mouse', button: 0, clientX: 350, clientY: 275 }));
        const enlargedImageCanPan = Number(lightboxStage.dataset.panX) !== 0 && Number(lightboxStage.dataset.panY) !== 0;
        lightbox.querySelector('[data-lightbox-zoom-reset]').click();
        const fitScreenResetsPan = lightboxStage.dataset.zoom === '1' && lightboxStage.dataset.panX === '0' && lightboxStage.dataset.panY === '0';
        lightbox.querySelector('[data-lightbox-next]').click();
        const lightboxNavigated = lightbox.dataset.currentAsset === 'asset-20';
        const directionalTransitionStarts = lightboxStage.classList.contains('is-switching-next');
        await new Promise(resolve => setTimeout(resolve, 240));
        const directionalTransitionSettles = !lightboxStage.classList.contains('is-switching-next');
        lightbox.querySelector('[data-lightbox-close]').click();
        const firstCaption = document.querySelector('[data-asset-card="' + firstLibraryId + '"] .asset-card-copy');
        const secondLibraryId = visibleAssetCards[1].dataset.assetId;
        const secondCaption = document.querySelector('[data-asset-card="' + secondLibraryId + '"] .asset-card-copy');
        firstCaption.click();
        secondCaption.click();
        const captionClickMultiSelects =
          document.querySelector('[data-asset-card="' + firstLibraryId + '"]').getAttribute('aria-selected') === 'true' &&
          document.querySelector('[data-asset-card="' + secondLibraryId + '"]').getAttribute('aria-selected') === 'true' &&
          document.querySelector('[data-selection-summary]')?.textContent.includes('2 张');
        firstCaption.click();
        secondCaption.click();
        const captionClickTogglesOff = document.querySelector('[data-selection-summary]')?.textContent.trim() === '未选择图片';
        const beforeAdd = {
          links: count('[data-demo-listing]'),
          tracks: count('[data-gallery-track]'),
          originalRows: count('.gallery-track-row'),
          originalStrips: count('.gallery-strip'),
          visibleCards: count('.gallery-thumb'),
          libraryCards: count('[data-asset-card]'),
          libraryGroups: similarityGroups.size,
          largestLibraryGroup: Math.max(...groupSizes),
          variableLibraryGroups: new Set(groupSizes).size > 1,
          continuousLibraryWall: document.querySelectorAll('[data-similarity-cluster]').length === 0 &&
            visibleAssetCards.every(card => card.parentElement === libraryGrid),
          multiColumnLibraryWall: getComputedStyle(libraryGrid).gridTemplateColumns.split(' ').length >= 2,
          sameProductSameTone: [...productTones.values()].every(tones => tones.size === 1),
          largeLibraryCards: visibleAssetCards.every(card => card.getBoundingClientRect().width >= 190),
          lazyThumbnailVariants: visibleAssetCards.every(card => {
            const image = card.querySelector('.asset-card-visual img');
            return image?.loading === 'lazy' && image?.decoding === 'async' && image?.dataset.imageVariant === 'thumbnail';
          }),
          groupLabelHidden: visibleAssetCards.every(card => !card.textContent.includes('相似组')),
          allCardsHaveTime: visibleAssetCards.every(card => Boolean(card.querySelector('[data-asset-time]'))),
          importedTimeFallback: Boolean(document.querySelector('[data-date-kind="imported"]')?.textContent.includes('系统导入')),
          capturedTimePreserved: Boolean(document.querySelector('[data-date-kind="captured"]')?.textContent.includes('拍摄')),
          grabScrollWorks: firstStrip.scrollLeft > 0,
          pageHasNoHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth,
          lightboxOpened,
          lightboxTitle,
          fullSizeVariant,
          threeColumnViewer,
          multiColumnThumbLibrary,
          detailsOnRight,
          statusRemovedFromViewer,
          editorialInformationHierarchy,
          lightboxInformationUsesRealFields,
          mainImageHasNoBottomObstruction,
          thumbnailRailGrabScrollsVertically,
          viewerUsesFullWindow,
          lightboxAllGallery,
          lightboxThumbCount,
          activeThumbMatches,
          filmstripCanCollapse,
          filmstripJumpsAcrossGallery,
          completeImageMode,
          completeImageVisible,
          lightboxZoomed,
          enlargedImageCanPan,
          fitScreenResetsPan,
          lightboxNavigated,
          directionalTransitionStarts,
          directionalTransitionSettles,
          lightboxClosed: lightbox.hidden,
          previewDidNotSelect: document.querySelector('[data-selection-summary]')?.textContent.trim() === '未选择图片',
          scopeBoardPersistent,
          scopeNodeCount,
          td005VariantCodes,
          scopeChangedToTd005Black,
          parentHighlightsActiveVariant,
          scopeBoardStayedVisible,
          scopeReturnedToCurrent,
          captionClickMultiSelects,
          captionClickTogglesOff,
          totalAssets: document.querySelector('[data-asset-count="all"]')?.textContent.trim() || '',
          pendingAssets: document.querySelector('[data-asset-count="pending"]')?.textContent.trim() || '',
          usedAssets: document.querySelector('[data-asset-count="used"]')?.textContent.trim() || '',
          historyAssets: document.querySelector('[data-asset-count="history"]')?.textContent.trim() || '',
          libraryHeading: document.querySelector('[data-asset-library] h2')?.textContent.trim() || '',
          libraryScope: document.querySelector('[data-library-scope].active')?.textContent.replace(/\s+/g, ' ').trim() || '',
          selectionSummary: document.querySelector('[data-selection-summary]')?.textContent.trim() || '',
          testedControls: count('.main-test-controls'),
          longBadges: count('.main-long-companion'),
          dropzones: count('[data-gallery-dropzone]'),
          helper: document.querySelector('.gallery-section-head > span')?.textContent.trim() || '',
          firstTestState: document.querySelector('.main-tested-toggle')?.textContent.trim() || '',
          firstCtrLabel: document.querySelector('.main-ctr-field span')?.textContent.trim() || '',
          firstCardTitle: document.querySelector('.gallery-thumb .gallery-thumb-cap b')?.textContent.trim() || '',
          lastCardTitle: [...document.querySelectorAll('.gallery-thumb .gallery-thumb-cap b')].at(-1)?.textContent.trim() || '',
          productCode: document.querySelector('.demo-product b')?.textContent.trim() || '',
          productName: document.querySelector('.demo-product span')?.textContent.trim() || '',
          heading: document.querySelector('.gallery-section-head h2')?.textContent.trim() || '',
          openHref: openButton?.href || '',
          openTarget: openButton?.target || '',
        };

        document.querySelector('[data-add-listing]').click();
        await new Promise(resolve => setTimeout(resolve, 50));
        const addPanel = document.querySelector('[data-add-panel]');
        const addUrl = addPanel.querySelector('[name="new-url"]');
        addUrl.value = 'https://www.amazon.com/dp/TD006';
        addPanel.querySelector('[data-confirm-add]').click();

        const afterAdd = {
          links: count('[data-demo-listing]'),
          tracks: count('[data-gallery-track]'),
          newTrackEmpty: Boolean(document.querySelector('.gallery-track-row:last-child [data-track-empty]')),
          undoVisible: !document.querySelector('[data-undo-bar]').hidden,
          keysMatch: [...document.querySelectorAll('[data-demo-listing]')].every(row =>
            document.querySelector('[data-gallery-track="' + row.dataset.demoListing + '"]')),
        };

        document.querySelector('[data-undo]').click();
        const afterUndo = {
          links: count('[data-demo-listing]'),
          tracks: count('[data-gallery-track]'),
        };

        const pendingCard = document.querySelector('[data-asset-card]');
        const pendingId = pendingCard.dataset.assetId;
        pendingCard.querySelector('.asset-select-marker').click();
        const transfer = new DataTransfer();
        pendingCard.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: transfer }));
        const secondTrack = document.querySelector('[data-gallery-track="taobao-distribution"] [data-gallery-dropzone]');
        secondTrack.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }));
        secondTrack.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));

        const afterDrop = {
          pendingAssets: document.querySelector('[data-asset-count="pending"]')?.textContent.trim() || '',
          usedAssets: document.querySelector('[data-asset-count="used"]')?.textContent.trim() || '',
          secondTrackCards: document.querySelectorAll('[data-gallery-track="taobao-distribution"] .gallery-thumb').length,
          movedCardInTrack: Boolean(document.querySelector('[data-gallery-track="taobao-distribution"] [data-asset-id="' + pendingId + '"]')),
          hiddenFromPending: !document.querySelector('[data-asset-card="' + pendingId + '"]'),
          selectionSummary: document.querySelector('[data-selection-summary]')?.textContent.trim() || '',
          undoVisible: !document.querySelector('[data-undo-bar]').hidden,
        };

        document.querySelector('[data-gallery-track="taobao-distribution"] [data-asset-id="' + pendingId + '"] [data-withdraw]').click();
        document.querySelector('[data-asset-filter="history"]').click();
        const historyCard = document.querySelector('[data-asset-card="' + pendingId + '"]');
        const afterWithdraw = {
          historyAssets: document.querySelector('[data-asset-count="history"]')?.textContent.trim() || '',
          removedFromTrack: !document.querySelector('[data-gallery-track="taobao-distribution"] [data-asset-id="' + pendingId + '"]'),
          visibleInHistory: Boolean(historyCard),
          retainedMetric: historyCard?.textContent.includes('历史') || false,
        };
        return { beforeAdd, afterAdd, afterUndo, afterDrop, afterWithdraw };
      })()`,
    });

    socket.close();
    assert.equal(result.exceptionDetails, undefined, result.exceptionDetails?.exception?.description);
    const observed = result.result.value;
    assert.deepEqual(observed.beforeAdd, {
      links: 3,
      tracks: 3,
      originalRows: 3,
      originalStrips: 3,
      visibleCards: 17,
      libraryCards: 40,
      libraryGroups: 11,
      largestLibraryGroup: 7,
      variableLibraryGroups: true,
      continuousLibraryWall: true,
      multiColumnLibraryWall: true,
      sameProductSameTone: true,
      largeLibraryCards: true,
      lazyThumbnailVariants: true,
      groupLabelHidden: true,
      allCardsHaveTime: true,
      importedTimeFallback: true,
      capturedTimePreserved: true,
      grabScrollWorks: true,
      pageHasNoHorizontalOverflow: true,
      lightboxOpened: true,
      lightboxTitle: '主图 03',
      fullSizeVariant: 'original',
      threeColumnViewer: true,
      multiColumnThumbLibrary: true,
      detailsOnRight: true,
      statusRemovedFromViewer: true,
      editorialInformationHierarchy: true,
      lightboxInformationUsesRealFields: true,
      mainImageHasNoBottomObstruction: true,
      thumbnailRailGrabScrollsVertically: true,
      viewerUsesFullWindow: true,
      lightboxAllGallery: true,
      lightboxThumbCount: 40,
      activeThumbMatches: true,
      filmstripCanCollapse: true,
      filmstripJumpsAcrossGallery: true,
      completeImageMode: true,
      completeImageVisible: true,
      lightboxZoomed: true,
      enlargedImageCanPan: true,
      fitScreenResetsPan: true,
      lightboxNavigated: true,
      directionalTransitionStarts: true,
      directionalTransitionSettles: true,
      lightboxClosed: true,
      previewDidNotSelect: true,
      scopeBoardPersistent: true,
      scopeNodeCount: 9,
      td005VariantCodes: ['TD005-B', 'TD005-W'],
      scopeChangedToTd005Black: true,
      parentHighlightsActiveVariant: true,
      scopeBoardStayedVisible: true,
      scopeReturnedToCurrent: true,
      captionClickMultiSelects: true,
      captionClickTogglesOff: true,
      totalAssets: '40',
      pendingAssets: '21',
      usedAssets: '17',
      historyAssets: '2',
      libraryHeading: '产品图片库',
      libraryScope: 'TD006高尔夫羊皮手套',
      selectionSummary: '未选择图片',
      testedControls: 17,
      longBadges: 17,
      dropzones: 3,
      helper: '同一行拖动换位 · 拖到另一行复用 · 空白处左右浏览',
      firstTestState: '未测图',
      firstCtrLabel: '点击率',
      firstCardTitle: '主图 03',
      lastCardTitle: '主图 19',
      productCode: 'TD006',
      productName: '高尔夫羊皮手套',
      heading: '主图 · 按链接',
      openHref: 'https://example.com/td006-a',
      openTarget: '_blank',
    });
    assert.deepEqual(observed.afterAdd, {
      links: 4,
      tracks: 4,
      newTrackEmpty: true,
      undoVisible: true,
      keysMatch: true,
    });
    assert.deepEqual(observed.afterUndo, { links: 3, tracks: 3 });
    assert.deepEqual(observed.afterDrop, {
      pendingAssets: '20',
      usedAssets: '18',
      secondTrackCards: 6,
      movedCardInTrack: true,
      hiddenFromPending: true,
      selectionSummary: '未选择图片',
      undoVisible: true,
    });
    assert.deepEqual(observed.afterWithdraw, {
      historyAssets: '3',
      removedFromTrack: true,
      visibleInHistory: true,
      retainedMetric: true,
    });
  } finally {
    if (browser.exitCode === null) {
      browser.kill();
      await Promise.race([once(browser, 'exit'), delay(1000)]);
    }
    await rm(profilePath, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('颜色款使用与基础货号一致的独立圆角卡片', async () => {
  const profilePath = await mkdtemp(path.join(tmpdir(), 'ozero-scope-rail-'));
  const browser = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profilePath}`,
    'about:blank',
  ], { stdio: 'ignore' });

  try {
    const port = await waitForDebugPort(profilePath);
    const socket = await connectToPage(port, pathToFileURL(demoPath).href);
    const send = createProtocol(socket);
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(250);

    const result = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const board = document.querySelector('[data-scope-board]');
        const rails = [...document.querySelectorAll('[data-scope-family-rail]')];
        const microfiber = document.querySelector('[data-scope-family-rail="microfiber"]');
        const family = microfiber?.querySelector('[data-product-family="td005"]');
        const variants = [...(family?.querySelectorAll('[data-product-scope]') || [])];
        const variantOrder = variants.map(item => item.dataset.productScope);
        const base = family?.querySelector('[data-product-scope="td005"]');
        const black = family?.querySelector('[data-product-scope="td005-b"]');
        const white = family?.querySelector('[data-product-scope="td005-w"]');
        const variantPanel = family?.querySelector('[data-variant-children]');
        const variantPanelVisibleByDefault = variantPanel?.hidden === false;
        const productUnits = [...board.querySelectorAll('.scope-product-unit')];
        const cleanProductHeads = productUnits.length === 4 && productUnits.every(unit => {
          const head = unit.querySelector(':scope > .scope-product-head');
          const node = head?.querySelector(':scope > [data-product-scope]');
          if(!head || !node || head.querySelector('[data-add-variant-for]'))return false;
          const headRect = head.getBoundingClientRect();
          const nodeRect = node.getBoundingClientRect();
          return Math.abs(headRect.left - nodeRect.left) <= 1 && Math.abs(headRect.right - nodeRect.right) <= 1;
        });
        const leatherUnits = [...document.querySelectorAll('[data-scope-family-rail="leather"] .scope-product-unit')];
        const leatherRects = leatherUnits.map(item => item.getBoundingClientRect());
        const leatherProductsHorizontal = leatherRects.length === 3 && leatherRects.every((rect,index) =>
          index === 0 || (Math.abs(rect.top - leatherRects[0].top) <= 2 && rect.left > leatherRects[index - 1].right)
        );
        const railRects = rails.map(item => item.getBoundingClientRect());
        const iconless = !document.querySelector('.scope-variant-preview, [data-scope-color-icon]');
        const twoColumns = railRects.length === 2 &&
          Math.abs(railRects[0].top - railRects[1].top) <= 2 &&
          railRects[1].left > railRects[0].right;
        const baseRect = base?.getBoundingClientRect();
        const blackRect = black?.getBoundingClientRect();
        const whiteRect = white?.getBoundingClientRect();
        const baseAboveVariants = Boolean(baseRect && blackRect && whiteRect) &&
          baseRect.bottom < blackRect.top &&
          Math.abs(blackRect.top - whiteRect.top) <= 2;
        const noConnectorLines = Boolean(variantPanel && black) &&
          getComputedStyle(variantPanel,'::before').content === 'none' &&
          getComputedStyle(variantPanel,'::after').content === 'none' &&
          getComputedStyle(black,'::before').content === 'none';
        const fullVariantNames = black?.textContent.includes('黑色超纤手套') &&
          white?.textContent.includes('白色超纤手套');
        const productHead = family?.querySelector(':scope > .scope-product-head');
        const variantList = variantPanel?.querySelector('.scope-variant-list');
        const productStyle = family ? getComputedStyle(family) : null;
        const productHeadStyle = productHead ? getComputedStyle(productHead) : null;
        const variantPanelStyle = variantPanel ? getComputedStyle(variantPanel) : null;
        const variantListStyle = variantList ? getComputedStyle(variantList) : null;
        const noNestedProductFrame = Boolean(productStyle && productHeadStyle && variantPanelStyle && variantListStyle) &&
          Number.parseFloat(productStyle.borderTopWidth) === 0 &&
          Number.parseFloat(productHeadStyle.borderTopWidth) > 0 &&
          Number.parseFloat(productHeadStyle.borderRadius) >= 8 &&
          Number.parseFloat(variantPanelStyle.borderTopWidth) === 0 &&
          Number.parseFloat(variantListStyle.borderTopWidth) === 0 &&
          Number.parseFloat(variantListStyle.borderRadius) === 0;
        const roundedVariantCards = [black,white].every(item => {
          const style = item ? getComputedStyle(item) : null;
          return style && Number.parseFloat(style.borderTopWidth) > 0 && Number.parseFloat(style.borderRadius) >= 8;
        });
        const noTrackOverflow = [...board.querySelectorAll('[data-scope-track]')].every(track =>
          track.scrollWidth <= track.clientWidth + 1
        );
        const manageButtons = [...board.querySelectorAll('[data-manage-product-relations]')];
        const singleModuleManageButton = manageButtons.length === 1 &&
          manageButtons[0].closest('.scope-board-head') !== null &&
          manageButtons[0].textContent.trim() === '管理产品关系';
        const relationshipManager = document.querySelector('[data-product-relationship-manager]');
        const managerInitiallyClosed = relationshipManager?.hidden === true;
        manageButtons[0]?.click();
        const managerOpens = relationshipManager?.hidden === false &&
          relationshipManager.textContent.includes('新增基础货号') &&
          relationshipManager.textContent.includes('新增颜色或款式') &&
          relationshipManager.textContent.includes('调整所属系列');
        relationshipManager?.querySelector('[data-close-product-relationship-manager]')?.click();
        const managerCloses = relationshipManager?.hidden === true;
        const variantBranchCount = board.querySelectorAll('[data-variant-children]').length;
        document.querySelector('[data-asset-filter="all"]')?.click();
        const scopeSnapshot = scope => {
          board.querySelector('[data-product-scope="' + scope + '"]')?.click();
          return {
            label: document.querySelector('[data-scope-current]')?.textContent.trim() || '',
            meta: document.querySelector('[data-scope-meta]')?.textContent.trim() || '',
            total: document.querySelector('[data-asset-count="all"]')?.textContent.trim() || '',
            visibleCards: document.querySelectorAll('[data-asset-card]').length,
            emptyText: document.querySelector('.asset-empty')?.textContent.trim() || '',
          };
        };
        const categoryScope = scopeSnapshot('all');
        const leatherScope = scopeSnapshot('leather');
        const currentScope = scopeSnapshot('current');
        const emptyProductScope = scopeSnapshot('5043');
        const variantPanelStaysVisible = variantPanel?.hidden === false;
        black?.click();
        return {
          railCount: rails.length,
          iconless,
          twoColumns,
          variantOrder,
          cleanProductHeads,
          leatherProductsHorizontal,
          variantPanelVisibleByDefault,
          variantPanelStaysVisible,
          noConnectorLines,
          baseAboveVariants,
          fullVariantNames,
          noNestedProductFrame,
          roundedVariantCards,
          noTrackOverflow,
          singleModuleManageButton,
          managerInitiallyClosed,
          managerOpens,
          managerCloses,
          variantBranchCount,
          categoryScope,
          leatherScope,
          currentScope,
          emptyProductScope,
          selectedBlack: black?.classList.contains('active') || false,
          parentHighlights: family?.classList.contains('contains-active') || false,
          scopeLabel: document.querySelector('[data-scope-current]')?.textContent.trim() || '',
          noPageOverflow: document.documentElement.scrollWidth <= window.innerWidth,
        };
      })()`,
    });

    assert.deepEqual(result.result.value, {
      railCount: 2,
      iconless: true,
      twoColumns: true,
      variantOrder: ['td005', 'td005-b', 'td005-w'],
      cleanProductHeads: true,
      leatherProductsHorizontal: true,
      variantPanelVisibleByDefault: true,
      variantPanelStaysVisible: true,
      noConnectorLines: true,
      baseAboveVariants: true,
      fullVariantNames: true,
      noNestedProductFrame: true,
      roundedVariantCards: true,
      noTrackOverflow: true,
      singleModuleManageButton: true,
      managerInitiallyClosed: true,
      managerOpens: true,
      managerCloses: true,
      variantBranchCount: 1,
      categoryScope: {
        label: '全部高尔夫手套',
        meta: '40 张图片 · 整个类目',
        total: '40',
        visibleCards: 16,
        emptyText: '',
      },
      leatherScope: {
        label: '羊皮系列',
        meta: '40 张图片 · 系列图库',
        total: '40',
        visibleCards: 16,
        emptyText: '',
      },
      currentScope: {
        label: 'TD006 · 高尔夫羊皮手套',
        meta: '40 张图片 · 当前图库',
        total: '40',
        visibleCards: 16,
        emptyText: '',
      },
      emptyProductScope: {
        label: '5043 · 粉色全指手套',
        meta: '0 张图片 · 独立产品图库',
        total: '0',
        visibleCards: 0,
        emptyText: '该产品还没有图片，可以从“导入图片”添加。',
      },
      selectedBlack: true,
      parentHighlights: true,
      scopeLabel: 'TD005-B · 黑色超纤手套',
      noPageOverflow: true,
    });

    await send('Emulation.setDeviceMetricsOverride', {
      width: 620,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(100);
    const narrowResult = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const rails = [...document.querySelectorAll('[data-scope-family-rail]')];
        const rects = rails.map(item => item.getBoundingClientRect());
        return {
          stacked: rects.length === 2 && rects[1].top > rects[0].bottom,
          noPageOverflow: document.documentElement.scrollWidth <= window.innerWidth,
        };
      })()`,
    });
    assert.deepEqual(narrowResult.result.value, {
      stacked: true,
      noPageOverflow: true,
    });
  } finally {
    if (browser.exitCode === null) {
      browser.kill();
      await Promise.race([once(browser, 'exit'), delay(1000)]);
    }
    await rm(profilePath, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('图库支持整卡批量选择并拖动到具体产品重新归类', async () => {
  const profilePath = await mkdtemp(path.join(tmpdir(), 'ozero-asset-reclassify-'));
  const browser = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profilePath}`,
    'about:blank',
  ], { stdio: 'ignore' });

  try {
    const port = await waitForDebugPort(profilePath);
    const socket = await connectToPage(port, pathToFileURL(demoPath).href);
    const send = createProtocol(socket);
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(250);

    const result = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const library = document.querySelector('.asset-library');
        const lightbox = document.querySelector('[data-asset-lightbox]');
        const initialCards = [...document.querySelectorAll('[data-asset-card]')];
        const firstFourIds = initialCards.slice(0,4).map(card => card.dataset.assetId);
        const originalScopes = Object.fromEntries(firstFourIds.map(id => [id,imageById(id).productScope]));

        initialCards[0].querySelector('.asset-select-marker').click();
        const markerStartsSelectionMode = library.classList.contains('is-selection-mode') &&
          initialCards[0].getAttribute('aria-selected') === 'true';

        initialCards[1].querySelector('.asset-card-visual').click();
        const wholeCardSelectsWithoutOpening = initialCards[1].getAttribute('aria-selected') === 'true' && lightbox.hidden;
        if(!lightbox.hidden)document.querySelector('[data-lightbox-close]').click();

        initialCards[3].querySelector('.asset-card-visual').dispatchEvent(new MouseEvent('click',{
          bubbles:true,cancelable:true,shiftKey:true
        }));
        const shiftSelectsRange = firstFourIds.every(id => selectedAssetIds.has(id));

        initialCards[1].querySelector('.asset-card-visual').dispatchEvent(new MouseEvent('click',{
          bubbles:true,cancelable:true,ctrlKey:true
        }));
        const controlTogglesOne = !selectedAssetIds.has(firstFourIds[1]) && selectedAssetIds.size === 3;
        initialCards[1].querySelector('.asset-card-visual').dispatchEvent(new MouseEvent('click',{
          bubbles:true,cancelable:true,ctrlKey:true
        }));

        const transfer = new DataTransfer();
        initialCards[0].dispatchEvent(new DragEvent('dragstart',{
          bubbles:true,cancelable:true,dataTransfer:transfer
        }));
        const dragIds = transfer.getData('text/plain').split(',').filter(Boolean);
        const groupDragPreview = dragIds.length === 4 &&
          document.querySelector('[data-asset-drag-count]')?.textContent.includes('4 张');

        const aggregateTarget = document.querySelector('[data-product-scope="microfiber"]');
        const aggregateDragOver = new DragEvent('dragover',{
          bubbles:true,cancelable:true,dataTransfer:transfer
        });
        aggregateTarget.dispatchEvent(aggregateDragOver);

        const target = document.querySelector('[data-product-scope="td005-b"]');
        const targetDragOver = new DragEvent('dragover',{
          bubbles:true,cancelable:true,dataTransfer:transfer
        });
        target.dispatchEvent(targetDragOver);
        const onlyConcreteProductsAcceptDrop = !aggregateDragOver.defaultPrevented &&
          targetDragOver.defaultPrevented && target.classList.contains('is-asset-drop-target');

        target.dispatchEvent(new DragEvent('drop',{
          bubbles:true,cancelable:true,dataTransfer:transfer
        }));
        const movedToTarget = firstFourIds.every(id => imageById(id).productScope === 'td005-b');
        const targetOpened = currentLibraryScope === 'td005-b' &&
          document.querySelector('[data-scope-current]').textContent.includes('TD005-B');
        const selectionPersistsAtTarget = firstFourIds.every(id => selectedAssetIds.has(id)) &&
          [...document.querySelectorAll('[data-asset-card][aria-selected="true"]')].length === 4;
        const undoOffered = !document.querySelector('[data-undo-bar]').hidden &&
          document.querySelector('[data-undo-message]').textContent.includes('4 张图片');

        document.querySelector('[data-undo]').click();
        const undoRestoresOriginalScope = firstFourIds.every(id => imageById(id).productScope === originalScopes[id]) &&
          currentLibraryScope === 'current' && document.querySelector('[data-undo-bar]').hidden;

        return {
          markerStartsSelectionMode,
          wholeCardSelectsWithoutOpening,
          shiftSelectsRange,
          controlTogglesOne,
          groupDragPreview,
          onlyConcreteProductsAcceptDrop,
          movedToTarget,
          targetOpened,
          selectionPersistsAtTarget,
          undoOffered,
          undoRestoresOriginalScope,
          noPageOverflow:document.documentElement.scrollWidth <= window.innerWidth,
        };
      })()`,
    });

    assert.deepEqual(result.result.value, {
      markerStartsSelectionMode: true,
      wholeCardSelectsWithoutOpening: true,
      shiftSelectsRange: true,
      controlTogglesOne: true,
      groupDragPreview: true,
      onlyConcreteProductsAcceptDrop: true,
      movedToTarget: true,
      targetOpened: true,
      selectionPersistsAtTarget: true,
      undoOffered: true,
      undoRestoresOriginalScope: true,
      noPageOverflow: true,
    });
  } finally {
    if (browser.exitCode === null) {
      browser.kill();
      await Promise.race([once(browser, 'exit'), delay(1000)]);
    }
    await rm(profilePath, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('开始拖动图片时出现可直接投放的产品归类悬浮窗', async () => {
  const profilePath = await mkdtemp(path.join(tmpdir(), 'ozero-asset-drop-palette-'));
  const browser = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profilePath}`,
    'about:blank',
  ], { stdio: 'ignore' });

  try {
    const port = await waitForDebugPort(profilePath);
    const socket = await connectToPage(port, pathToFileURL(demoPath).href);
    const send = createProtocol(socket);
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(250);

    const result = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const cards = [...document.querySelectorAll('[data-asset-card]')];
        const ids = cards.slice(0,2).map(card => card.dataset.assetId);
        cards[0].querySelector('.asset-select-marker').click();
        cards[1].querySelector('.asset-card-visual').click();

        const transfer = new DataTransfer();
        cards[0].dispatchEvent(new DragEvent('dragstart',{
          bubbles:true,cancelable:true,dataTransfer:transfer
        }));

        const palette = document.querySelector('[data-product-drop-palette]');
        const rect = palette?.getBoundingClientRect();
        const groupLabels = [...(palette?.querySelectorAll('[data-drop-family-label]')||[])].map(node => node.textContent.trim());
        const targetScopes = [...(palette?.querySelectorAll('[data-palette-product-scope]')||[])].map(node => node.dataset.paletteProductScope);
        const currentTarget = palette?.querySelector('[data-palette-product-scope="current"]');
        const target = palette?.querySelector('[data-palette-product-scope="td005-b"]');
        const opensImmediately = !!palette && !palette.hidden;
        const showsSelectionCount = palette?.querySelector('[data-drop-palette-count]')?.textContent.includes('2 张')||false;
        const groupsProducts = JSON.stringify(groupLabels)===JSON.stringify(['羊皮系列','超纤系列']);
        const listsConcreteTargets = JSON.stringify(targetScopes)===JSON.stringify(['current','5043','5042','td005','td005-b','td005-w']);
        const marksCurrentLocation = currentTarget?.getAttribute('aria-disabled')==='true' && currentTarget?.textContent.includes('当前位置');
        const staysInsideViewport = !!rect && rect.left>=0 && rect.right<=innerWidth && rect.top>=0 && rect.bottom<=innerHeight;
        const dragOver = new DragEvent('dragover',{
          bubbles:true,cancelable:true,dataTransfer:transfer
        });
        target?.dispatchEvent(dragOver);
        const targetHighlights = dragOver.defaultPrevented && target?.classList.contains('is-asset-drop-target');

        target?.dispatchEvent(new DragEvent('drop',{
          bubbles:true,cancelable:true,dataTransfer:transfer
        }));

        return {
          opensImmediately,
          showsSelectionCount,
          groupsProducts,
          listsConcreteTargets,
          marksCurrentLocation,
          staysInsideViewport,
          targetHighlights,
          dropMovesSelection:ids.every(id => imageById(id).productScope==='td005-b'),
          closesAfterDrop:palette?.hidden===true,
          noPageOverflow:document.documentElement.scrollWidth<=innerWidth,
        };
      })()`,
    });

    assert.deepEqual(result.result.value, {
      opensImmediately:true,
      showsSelectionCount:true,
      groupsProducts:true,
      listsConcreteTargets:true,
      marksCurrentLocation:true,
      staysInsideViewport:true,
      targetHighlights:true,
      dropMovesSelection:true,
      closesAfterDrop:true,
      noPageOverflow:true,
    });
  } finally {
    if (browser.exitCode === null) {
      browser.kill();
      await Promise.race([once(browser, 'exit'), delay(1000)]);
    }
    await rm(profilePath, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test('图库总览保留链接图片、选择可退出且大图显示所属产品', async () => {
  const profilePath = await mkdtemp(path.join(tmpdir(), 'ozero-asset-product-colors-'));
  const browser = spawn(chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${profilePath}`,
    'about:blank',
  ], { stdio: 'ignore' });

  try {
    const port = await waitForDebugPort(profilePath);
    const socket = await connectToPage(port, pathToFileURL(demoPath).href);
    const send = createProtocol(socket);
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await delay(250);

    const result = await send('Runtime.evaluate', {
      returnByValue: true,
      expression: `(() => {
        const initiallyLinkedCard = document.querySelector('[data-asset-card="asset-0"]');
        const defaultFilterShowsLinkedImages = currentAssetFilter==='all' &&
          document.querySelector('[data-asset-filter="all"]').classList.contains('active') &&
          Boolean(initiallyLinkedCard) &&
          initiallyLinkedCard.querySelector('.asset-usage')?.textContent.includes('天猫旗舰店');
        const completeGalleryVisibleWithoutExtraButton = document.querySelectorAll('[data-asset-card]').length===40 &&
          Boolean(document.querySelector('[data-asset-card="asset-33"]')) &&
          !document.querySelector('[data-show-more]');
        const assignments = {
          'asset-19':'td005-b',
          'asset-20':'td005-w',
          'asset-21':'td005-b',
          'asset-22':'5043',
          'asset-23':'5042'
        };
        Object.entries(assignments).forEach(([id,scope]) => { imageById(id).productScope=scope; });
        currentAssetFilter='all';
        activateProductScope('all');
        renderAssetLibrary();

        const card = id => document.querySelector('[data-asset-card="'+id+'"]');
        const copyColor = id => getComputedStyle(card(id).querySelector('.asset-card-copy')).backgroundColor;
        const cardColor = id => getComputedStyle(card(id)).backgroundColor;
        const blackOne = card('asset-19');
        const blackTwo = card('asset-21');
        const white = card('asset-20');
        const pinkFull = card('asset-22');
        const pinkHalf = card('asset-23');
        const grid = document.querySelector('[data-asset-grid]');
        const allCards = [...document.querySelectorAll('[data-asset-card]')];
        const initialBlackColor = copyColor('asset-19');
        const sameProductSameBottomColor = initialBlackColor===copyColor('asset-21');
        const differentProductsDiffer = initialBlackColor!==copyColor('asset-20') && copyColor('asset-22')!==copyColor('asset-23');
        const productCodesVisible = blackOne.querySelector('[data-asset-product-code]')?.textContent==='TD005-B' &&
          white.querySelector('[data-asset-product-code]')?.textContent==='TD005-W' &&
          pinkFull.querySelector('[data-asset-product-code]')?.textContent==='5043' &&
          pinkHalf.querySelector('[data-asset-product-code]')?.textContent==='5042';
        const continuousGallery = allCards.every(card => card.parentElement===grid) &&
          getComputedStyle(grid).gridTemplateColumns.split(' ').length>=2;
        const sameProductSameCardColor = cardColor('asset-19')===cardColor('asset-21');
        const differentProductsUseDifferentCardColors = cardColor('asset-19')!==cardColor('asset-20') &&
          cardColor('asset-22')!==cardColor('asset-23');
        const similarityLabelHidden = allCards.every(card => !card.textContent.includes('相似组'));

        const initialMarker = blackOne.querySelector('.asset-select-marker');
        const markerRect = initialMarker.getBoundingClientRect();
        const emptyLargerSelectionMarker = initialMarker.textContent.trim()==='' && markerRect.width>=28 && markerRect.height>=28;
        const clearSelectionButton = document.querySelector('[data-clear-selection]');
        const persistentClearSelectionButton = Boolean(clearSelectionButton) && !clearSelectionButton.hidden &&
          clearSelectionButton.disabled && clearSelectionButton.textContent.includes('Esc');

        blackOne.querySelector('.asset-card-visual').click();
        const lightbox = document.querySelector('[data-asset-lightbox]');
        const lightboxShowsProduct = !lightbox.hidden &&
          lightbox.querySelector('[data-lightbox-product]')?.textContent.trim()==='TD005-B · 黑色超纤手套';
        lightbox.querySelector('[data-lightbox-close]').click();

        card('asset-19').querySelector('.asset-select-marker').click();
        card('asset-21').querySelector('.asset-select-marker').dispatchEvent(new MouseEvent('click',{
          bubbles:true,cancelable:true,shiftKey:true
        }));
        const shiftRangeSelected = ['asset-19','asset-20','asset-21'].every(id=>selectedAssetIds.has(id)) &&
          !clearSelectionButton.disabled;
        clearSelectionButton.click();
        const physicalButtonClearsSelection = selectedAssetIds.size===0 && clearSelectionButton.disabled &&
          card('asset-19').querySelector('.asset-select-marker').textContent.trim()==='';

        card('asset-19').querySelector('.asset-select-marker').click();
        card('asset-21').querySelector('.asset-select-marker').dispatchEvent(new MouseEvent('click',{
          bubbles:true,cancelable:true,shiftKey:true
        }));
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
        const escapeClearsShiftSelection = selectedAssetIds.size===0 && clearSelectionButton.disabled &&
          document.querySelector('[data-selection-summary]')?.textContent.trim()==='未选择图片';

        const movableBlack = card('asset-19');
        movableBlack.querySelector('.asset-select-marker').click();
        const transfer = new DataTransfer();
        movableBlack.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:transfer}));
        const target = document.querySelector('[data-palette-product-scope="5043"]');
        target.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:transfer}));
        target.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
        const movedCard = card('asset-19');
        const stayedInOriginalScope = currentLibraryScope==='all' &&
          document.querySelector('[data-product-scope="all"]').classList.contains('active') &&
          document.querySelector('[data-scope-current]')?.textContent.includes('全部高尔夫手套');

        return {
          defaultFilterShowsLinkedImages,
          completeGalleryVisibleWithoutExtraButton,
          sameProductSameBottomColor,
          differentProductsDiffer,
          productCodesVisible,
          continuousGallery,
          sameProductSameCardColor,
          differentProductsUseDifferentCardColors,
          similarityLabelHidden,
          emptyLargerSelectionMarker,
          persistentClearSelectionButton,
          lightboxShowsProduct,
          shiftRangeSelected,
          physicalButtonClearsSelection,
          escapeClearsShiftSelection,
          stayedInOriginalScope,
          movedCardChangesIdentity:movedCard?.dataset.productScope==='5043' &&
            movedCard.querySelector('[data-asset-product-code]')?.textContent==='5043' &&
            getComputedStyle(movedCard.querySelector('.asset-card-copy')).backgroundColor!==initialBlackColor,
          noPageOverflow:document.documentElement.scrollWidth<=innerWidth,
        };
      })()`,
    });

    assert.deepEqual(result.result.value, {
      defaultFilterShowsLinkedImages:true,
      completeGalleryVisibleWithoutExtraButton:true,
      sameProductSameBottomColor:true,
      differentProductsDiffer:true,
      productCodesVisible:true,
      continuousGallery:true,
      sameProductSameCardColor:true,
      differentProductsUseDifferentCardColors:true,
      similarityLabelHidden:true,
      emptyLargerSelectionMarker:true,
      persistentClearSelectionButton:true,
      lightboxShowsProduct:true,
      shiftRangeSelected:true,
      physicalButtonClearsSelection:true,
      escapeClearsShiftSelection:true,
      stayedInOriginalScope:true,
      movedCardChangesIdentity:true,
      noPageOverflow:true,
    });
  } finally {
    if (browser.exitCode === null) {
      browser.kill();
      await Promise.race([once(browser, 'exit'), delay(1000)]);
    }
    await rm(profilePath, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
