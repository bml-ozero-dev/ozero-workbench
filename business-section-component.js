(() => {
  'use strict';

  const view = window.OzeroBusinessSectionView;
  const mountBehavior = window.mountOzeroBusinessSectionBehavior;
  if (!view || typeof mountBehavior !== 'function') {
    throw new Error('产品资料模块依赖未按顺序加载');
  }

  function extractOverlayStyle(pageDocument, cssText) {
    const source = pageDocument.createElement('style');
    source.media = 'not all';
    source.textContent = cssText;
    pageDocument.head.append(source);
    const collect = rules => [...rules].map(rule => {
      if (rule.type === CSSRule.STYLE_RULE) {
        return rule.selectorText.includes('.asset-lightbox') ? rule.cssText : '';
      }
      if (rule.type === CSSRule.MEDIA_RULE) {
        const nested = collect(rule.cssRules);
        return nested ? `@media ${rule.conditionText}{${nested}}` : '';
      }
      if (rule.type === CSSRule.KEYFRAMES_RULE && rule.name.startsWith('asset-viewer-')) {
        return rule.cssText;
      }
      return '';
    }).join('');
    const result = collect(source.sheet.cssRules);
    source.remove();
    return result;
  }

  function ensurePageOverlayStyle(pageDocument) {
    if (pageDocument.getElementById('ozero-business-section-page-style')) return;
    const style = pageDocument.createElement('style');
    style.id = 'ozero-business-section-page-style';
    style.textContent = `body.ozero-business-overlay-open{overflow:hidden!important}${extractOverlayStyle(pageDocument, view.style)}`;
    pageDocument.head.append(style);
  }

  function createDocumentFacade(host, shadowRoot, mount, overlay) {
    const pageDocument = host.ownerDocument;
    const syncPageLock = () => pageDocument.body.classList.toggle(
      'ozero-business-overlay-open',
      mount.classList.contains('asset-lightbox-open'),
    );
    const bodyClassList = {
      add(...tokens) { mount.classList.add(...tokens); syncPageLock(); },
      remove(...tokens) { mount.classList.remove(...tokens); syncPageLock(); },
      contains(token) { return mount.classList.contains(token); },
      toggle(token, force) {
        const result = force === undefined ? mount.classList.toggle(token) : mount.classList.toggle(token, force);
        syncPageLock();
        return result;
      },
    };
    const body = {
      append(...nodes) { mount.append(...nodes); },
      appendChild(node) { return mount.appendChild(node); },
      classList: bodyClassList,
    };

    const querySelector = selector => shadowRoot.querySelector(selector)
      || (overlay.matches(selector) ? overlay : overlay.querySelector(selector));
    const querySelectorAll = selector => [
      ...shadowRoot.querySelectorAll(selector),
      ...(overlay.matches(selector) ? [overlay] : []),
      ...overlay.querySelectorAll(selector),
    ];

    return {
      querySelector,
      querySelectorAll,
      getElementById: id => shadowRoot.getElementById(id) || overlay.querySelector(`#${CSS.escape(id)}`),
      addEventListener: (...args) => pageDocument.addEventListener(...args),
      removeEventListener: (...args) => pageDocument.removeEventListener(...args),
      createElement: tag => pageDocument.createElement(tag),
      createTextNode: value => pageDocument.createTextNode(value),
      get activeElement() {
        return overlay.contains(pageDocument.activeElement) ? pageDocument.activeElement : shadowRoot.activeElement;
      },
      body,
      documentElement: host,
    };
  }

  class OzeroBusinessSection extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._applyWorkbenchData = null;
      this._pendingData = null;
      this._mounted = false;
      this._overlay = null;
    }

    connectedCallback() {
      if (this._mounted) return;
      this._mounted = true;
      ensurePageOverlayStyle(this.ownerDocument);
      this.shadowRoot.innerHTML = `<style>${view.style}</style><style>
        :host([split-workspace]){container:listing-pane / inline-size;min-width:0}
        :host([split-workspace]) .demo-shell{width:100%;padding:0 0 24px;margin:0}
        :host([split-workspace]) .manual-block{margin-top:0;box-shadow:none}
        :host([workspace-view="links"]) .listing-galleries{display:none}
        :host([workspace-view="images"]) .snapshot-business,:host([workspace-view="images"]) .snapshot-competitors{display:none}
        :host([workspace-view="images"]) .listing-galleries{display:block;padding:20px;border-top:0}
        :host([workspace-view="images"]) .tmall-gallery{display:none!important}
        .gallery-source-tools{padding:0 0 18px;border-bottom:1px solid var(--line);margin-bottom:18px}
        .source-intake,.source-filters{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
        .source-intake{justify-content:space-between;margin-bottom:16px}.source-intake strong{font-size:18px}.source-intake p{font-size:13px;color:var(--muted);margin:6px 0}
        .gallery-source-tools button,.gallery-source-tools select,.asset-metadata-edit{font:inherit;border:1px solid var(--line);border-radius:6px;padding:8px 12px;background:var(--bg);color:var(--ink);cursor:pointer}
        .source-filters{font-size:13px}.source-filters label{display:flex;align-items:center;gap:8px}.source-filters [data-source-history]{margin-left:auto}.gallery-source-tools.drop-ready{outline:2px dashed #91714e;outline-offset:6px}
        .asset-card[hidden]{display:none!important}.asset-metadata{font-size:12px;line-height:1.7;color:#796a5b;margin:8px 0}.asset-usage{flex-wrap:wrap}.asset-usage i{white-space:normal}.asset-metadata-edit{font-size:12px;padding:5px 9px;margin-top:9px}
        .gallery-advanced-relations{margin:14px 0}.gallery-advanced-relations summary{cursor:pointer;font-size:12px;color:var(--muted);padding:10px 0}.gallery-advanced-relations .scope-board{margin-top:8px}
        :host([workspace-view="images"]) .asset-library-head{padding:12px 16px;gap:12px}
        :host([workspace-view="images"]) .asset-library-head h2,:host([workspace-view="images"]) .asset-library-head p,:host([workspace-view="images"]) .library-scope>span{display:none}
        :host([workspace-view="images"]) .asset-toolbar{padding:10px 16px;gap:10px}
        :host([workspace-view="images"]) .gallery-source-tools{padding:16px;margin-bottom:0}
        :host([workspace-view="images"]) .gallery-advanced-relations{margin:0;padding:0 16px}
        :host([workspace-view="images"]) [data-import-assets]{display:none}
        :host([workspace-view="images"]) .asset-grid{max-height:none;overflow:visible;overscroll-behavior:auto}
        :host([workspace-view="images"]) [data-toggle-library]{display:none}
        :host([workspace-view="images"]) .asset-library{min-width:0;background:#fffdf9;border:1px solid #d8d1c3;border-top:4px solid #30382f;border-radius:0 0 12px 12px;scroll-margin-top:16px}
        :host([workspace-view="images"]) .gallery-source-tools{padding:22px 22px 17px;background:#fffdf9;border-bottom:1px solid #ded7ca}
        :host([workspace-view="images"]) .source-intake strong{font-size:22px;font-weight:650}
        :host([workspace-view="images"]) .source-intake p{font-size:13px;color:#706b61;line-height:1.7}
        :host([workspace-view="images"]) [data-source-upload]{background:#414b3b;color:#fff;border-color:#414b3b}
        :host([workspace-view="images"]) .asset-grid{background:#f4f0e7;gap:16px;padding:20px}
        :host([workspace-view="images"]) .asset-card-copy{background:#fffdf9}
        :host([workspace-view="images"]) .asset-card-copy p,:host([workspace-view="images"]) .asset-card-copy time,:host([workspace-view="images"]) .asset-usage i{font-size:12px}
        @media(max-width:760px){:host([workspace-view="images"]) .listing-galleries{padding:12px}:host([workspace-view="images"]) .gallery-source-tools{padding:17px 14px}:host([workspace-view="images"]) .source-intake strong{font-size:18px}}

        :host([workspace-view="images"]) .ozero-business-root{overflow:visible}
        :host([workspace-view="images"]) .manual-block{overflow:clip}
        :host([workspace-view="images"]) .tmall-gallery{min-width:0;align-self:start;position:sticky;top:12px;max-height:calc(100cqh - 36px);overflow:auto;overscroll-behavior:contain;margin:0;background:var(--bg)}
        :host([workspace-view="images"]) .gallery-track-row{grid-template-columns:minmax(0,1fr);gap:8px}
        :host([workspace-view="images"]) .gallery-strip[data-gallery-dropzone]{min-height:80px;grid-auto-columns:112px;padding:4px}
        :host([workspace-view="images"]) .gallery-strip:has(.gallery-empty){grid-template-columns:minmax(0,1fr)}
        :host([workspace-view="images"]) .gallery-empty{min-width:0;min-height:70px;gap:2px}
        :host([workspace-view="images"]) .gallery-empty b{font-size:20px;line-height:1}
        :host([workspace-view="images"]) .gallery-track-row{padding:10px 0}
        :host([workspace-view="images"]) .gallery-section-head{flex-direction:column;align-items:flex-start}
        :host([workspace-view="images"]) .asset-grid{grid-template-columns:repeat(auto-fill,minmax(min(205px,100%),1fr))}
        :host([workspace-view="images"]) .section-tools,:host([workspace-view="images"]) .asset-tools{flex-wrap:wrap}
        :host([workspace-view="images"]) .asset-toolbar,:host([workspace-view="images"]) .asset-library-head,:host([workspace-view="images"]) .scope-board-head{flex-wrap:wrap;gap:12px}
        @container listing-pane (max-width:900px){
          :host([workspace-view="images"]) .listing-galleries{display:flex;flex-direction:column;padding:12px}
          :host([workspace-view="images"]) .tmall-gallery{position:static;max-height:none;width:100%}
        }
        @container listing-pane (max-width:1100px){
          .snapshot-business{grid-template-columns:minmax(0,1fr)}
          .snapshot-market{border-left:0;border-top:1px solid var(--line)}
          .snapshot-links,.snapshot-market,.snapshot-competitors,.listing-galleries{padding:22px 24px}
          .section-head,.section-tools,.asset-library-head,.asset-toolbar,.scope-board-head,.gallery-section-head{flex-wrap:wrap;align-items:flex-start}
          .section-tools,.asset-tools,.asset-filters{flex-wrap:wrap;gap:8px}
          .section-tools{width:100%;justify-content:space-between}
          .competitor-list{grid-template-columns:minmax(0,1fr)}
          .editor-card,.competitor .editor-card{grid-template-columns:repeat(2,minmax(0,1fr))}
          .editor-card>*,.section-head>*,.scope-board-head>*{min-width:0}
          .add-listing-panel{grid-template-columns:minmax(0,1fr)}
          .asset-library-head,.scope-board,.asset-toolbar,.asset-library-body{padding-left:16px;padding-right:16px}
          .scope-board-head,.asset-toolbar{flex-direction:column;gap:12px}
          .scope-board-meta{justify-content:flex-start;max-width:100%}
          .scope-path{flex-wrap:wrap}
          .scope-current-card{min-width:0;max-width:100%}
          .scope-branches,.scope-product-track,.scope-variant-list{grid-template-columns:minmax(0,1fr)}
          .scope-product-head{grid-template-columns:minmax(0,1fr)}
          .asset-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
          .asset-guide{flex-direction:column;gap:8px}
          .gallery-track-row{grid-template-columns:90px minmax(0,1fr);gap:12px}
          .gallery-strip{grid-auto-columns:calc((100% - 11px)/2)}
          .gallery-section-head>span{text-align:left}
          .entry-summary{min-width:0}
        }
        @container listing-pane (max-width:480px){
          .snapshot-links,.snapshot-market,.snapshot-competitors,.listing-galleries{padding:18px 14px}
          .entry-row{grid-template-columns:minmax(0,1fr)}
          .entry-summary{grid-template-columns:30px minmax(0,1fr) 82px 16px}
          .competitor .entry-summary{grid-template-columns:minmax(0,1fr) 82px 16px}
          .open-link{justify-self:start;margin:0 0 10px 43px}
          .editor-card,.competitor .editor-card{grid-template-columns:minmax(0,1fr)}
          .gallery-track-row{grid-template-columns:minmax(0,1fr)}
          .asset-grid{grid-template-columns:minmax(0,1fr)}
          .scope-relation-actions{flex-wrap:wrap}
        }
      </style><div class="ozero-business-root">${view.markup}</div>`;
      const mount = this.shadowRoot.querySelector('.ozero-business-root');
      this._overlay = this.shadowRoot.querySelector('[data-asset-lightbox]');
      this.ownerDocument.body.append(this._overlay);
      const facade = createDocumentFacade(this, this.shadowRoot, mount, this._overlay);
      const pageWindow = this.ownerDocument.defaultView;
      const previousApply = pageWindow.ozeroApplyWorkbenchData;
      pageWindow.__ozeroBusinessSectionEmit = state => this.dispatchEvent(new CustomEvent('ozero-change', {
        detail: state,
        bubbles: true,
        composed: true,
      }));
      pageWindow.__ozeroBusinessSectionImport = () => this.dispatchEvent(new CustomEvent('ozero-import', {
        bubbles: true,
        composed: true,
      }));

      mountBehavior(facade, pageWindow, { search: '' });
      this._applyWorkbenchData = pageWindow.ozeroApplyWorkbenchData;
      if (previousApply === undefined) delete pageWindow.ozeroApplyWorkbenchData;
      else pageWindow.ozeroApplyWorkbenchData = previousApply;

      if (this._pendingData) {
        const pending = this._pendingData;
        this._pendingData = null;
        this.applyData(pending);
      }
      this.dispatchEvent(new CustomEvent('ozero-ready', { bubbles: true, composed: true }));
    }

    disconnectedCallback() {
      this.ownerDocument.body.classList.remove('ozero-business-overlay-open');
      this._overlay?.remove();
      this._overlay = null;
    }

    applyData(data) {
      if (!this._applyWorkbenchData) {
        this._pendingData = data;
        return false;
      }
      this._applyWorkbenchData(data);
      return true;
    }
  }

  if (!customElements.get('ozero-business-section')) {
    customElements.define('ozero-business-section', OzeroBusinessSection);
  }
})();
