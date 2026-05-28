/**
 * QA Gmail QA Assistant - Panel UI
 * =====================================
 *
 * Injects a floating, draggable panel into the Gmail DOM using Shadow DOM
 * to fully isolate styles from Gmail's own CSS.
 *
 * Exposes:
 *   window.QAQAPanel.create(results, options)
 *   window.QAQAPanel.getChecklistState()
 *
 * Called by: content.js after running all QA checks.
 *
 * Architecture:
 *   document.body
 *     └── #qa-qa-assistant-panel-host  (position: fixed, z-index: MAX)
 *           └── #shadow-root (open)
 *                 ├── <style>   (panel.css injected via fetch)
 *                 └── .qa-qa-panel (dir="rtl"|"ltr")
 *                       ├── .panel-header   (draggable + lang picker)
 *                       ├── .summary-bar
 *                       ├── .tab-bar        (two tabs)
 *                       └── .tab-content
 *                             ├── #tab-overview  (results-list + disclaimer)
 *                             └── #tab-checklist (interactive checklist)
 */

(function () {
  'use strict';

  var t = window.QAI18n.t;

  // Reference to the current dark mode toggle button so resetDarkToggle() can
  // reach it without querying the Shadow DOM. Updated each time buildDarkToggleBtn() runs.
  var _darkToggleBtn = null;

  var STATUS_MAP = {
    pass: { icon: '✅', cssClass: 'status-pass' },
    warn: { icon: '⚠️', cssClass: 'status-warn' },
    fail: { icon: '❌', cssClass: 'status-fail' }
  };

  // ============================================================
  //  CLIPBOARD HELPERS
  // ============================================================

  function copyToClipboard(url, btn, originalText) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        showCopied(btn, originalText);
      }).catch(function () {
        // Primary API failed — try legacy fallback before giving up
        fallbackCopy(url, btn, originalText);
      });
    } else {
      fallbackCopy(url, btn, originalText);
    }
  }

  function fallbackCopy(url, btn, originalText) {
    var ta = document.createElement('textarea');
    ta.value = url;
    ta.style.cssText =
      'position:fixed;top:-9999px;left:-9999px;' +
      'opacity:0;pointer-events:none;z-index:-1;';
    ta.setAttribute('readonly', '');
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    var success = false;
    try {
      success = document.execCommand('copy');
    } catch (e) { /* fall through to failure feedback */ }
    ta.remove();
    btn.focus();
    if (success) {
      showCopied(btn, originalText);
    } else {
      showCopyFailed(btn, originalText);
    }
  }

  function showCopied(btn, originalText) {
    btn.textContent = '✔';
    btn.classList.add('copied');
    setTimeout(function () {
      btn.textContent = originalText;
      btn.classList.remove('copied');
    }, 2000);
  }

  function showCopyFailed(btn, originalText) {
    btn.textContent = '❌';
    btn.classList.add('copy-failed');
    setTimeout(function () {
      btn.textContent = originalText;
      btn.classList.remove('copy-failed');
    }, 2000);
  }

  function clampPosition(left, top, panelWidth, panelHeight) {
    panelWidth  = panelWidth  || 420;
    panelHeight = panelHeight || 300;
    return {
      left: Math.max(0, Math.min(window.innerWidth  - panelWidth,  left)),
      top:  Math.max(0, Math.min(window.innerHeight - panelHeight, top))
    };
  }

  /**
   * Creates the ⧉ copy button for an overview tab sub-item row.
   * Copies the raw URL to clipboard on click; shows ✔ or ❌ feedback.
   */
  function makeSubItemCopyBtn(url) {
    var btn = document.createElement('button');
    btn.className = 'subitem-copy-btn';
    btn.textContent = '⧉';
    btn.setAttribute('title', url);
    btn.setAttribute('aria-label', t('copy_url'));
    var originalText = btn.textContent;
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      copyToClipboard(url, btn, originalText);
    });
    return btn;
  }

  /**
   * Creates the 👁 focus button for a sub-item row.
   * Click → dispatches qa-qa-focus-scroll so content.js scrolls to the element.
   * mouseenter/mouseleave → dispatches qa-qa-focus-hover with active:true/false
   * and the specific errorId so content.js can guard against hover race conditions.
   *
   * @param {string} errorId  — data-qa-error-id value on the highlight target
   * @param {string} cssClass — 'subitem-focus-btn' (overview) or 'checklist-focus-btn' (checklist)
   */
  function makeFocusBtn(errorId, cssClass) {
    var btn = document.createElement('button');
    btn.className = cssClass || 'subitem-focus-btn';
    btn.textContent = '👁';
    btn.setAttribute('title', t('focus_btn'));
    btn.setAttribute('aria-label', t('focus_btn'));
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      e.preventDefault(); // CRITICAL: prevents checkbox toggle when inside <label>
      document.dispatchEvent(new CustomEvent('qa-qa-focus-scroll', { detail: { errorId: errorId } }));
    });
    btn.addEventListener('mouseenter', function () {
      document.dispatchEvent(new CustomEvent('qa-qa-focus-hover', { detail: { errorId: errorId, active: true } }));
    });
    btn.addEventListener('mouseleave', function () {
      // Send errorId (not null) — content.js guards: only exits isolation if
      // the leaving ID matches _activeIsolationId, preventing hover race conditions.
      document.dispatchEvent(new CustomEvent('qa-qa-focus-hover', { detail: { errorId: errorId, active: false } }));
    });
    return btn;
  }

  // Static manual QA checks — stored as dictionary keys, resolved at render time.
  var MANUAL_CHECK_KEYS = [
    { text: 'manual_campaign_name', hint: 'manual_campaign_name_hint' },
    { text: 'manual_utm_campaign', hint: 'manual_utm_campaign_hint' },
    { text: 'manual_preheader', hint: 'manual_preheader_hint' },
    { text: 'manual_sender', hint: 'manual_sender_hint' },
    { text: 'manual_coupon', hint: 'manual_coupon_hint' },
    { text: 'manual_links_qa', hint: 'manual_links_qa_hint' },
    { text: 'manual_mobile', hint: 'manual_mobile_hint' },
    { text: 'manual_dark_mode', hint: 'manual_dark_mode_hint' }
  ];

  // ============================================================
  //  PUBLIC API
  // ============================================================
  window.QAQAPanel = {
    /**
     * Creates the floating panel with the given QA results.
     * If a panel already exists, it is removed and replaced.
     *
     * @param {Array} results - Array of result objects from content.js
     * @param {Object} [options] - Optional settings
     * @param {Array}  [options.checklistState] - Boolean array of checkbox states to restore
     */
    create: async function (results, options) {
      var config = window.QA_QA_CONFIG;
      if (!config) {
        console.error('[QA] config.js not loaded. Cannot create panel.');
        return;
      }

      // Re-alias t to pick up the current language
      t = window.QAI18n.t;

      // ── In-session memory: capture position BEFORE destroying the old panel ──
      var existing = document.getElementById(config.PANEL_HOST_ID);
      var capturedPos = null;
      if (existing) {
        var r = existing.getBoundingClientRect();
        // Use exact coordinates — no clamping for in-session captures.
        // The panel is already on screen where the user placed it. Passing offsetHeight
        // through clampPosition causes top:0 when panelHeight > window.innerHeight.
        // clampPosition is still used for cross-session stored positions below.
        capturedPos = { left: r.left, top: r.top };
        existing.remove();
      }

      // ── Cross-session memory: load from storage only if no captured position ──
      var pos = capturedPos;
      if (!pos) {
        var stored = await new Promise(function (resolve) {
          chrome.storage.local.get('qa_qa_pos', function (res) {
            resolve((res && res.qa_qa_pos) || null);
          });
        });
        if (stored && typeof stored.left === 'number' && typeof stored.top === 'number') {
          pos = clampPosition(stored.left, stored.top);
        }
      }

      // ── Build position CSS: left-based when position known, right-based for default ──
      var posCSS = pos
        ? ('top:' + pos.top + 'px !important;left:' + pos.left + 'px !important;right:auto !important;')
        : ('top:80px !important;right:20px !important;left:auto !important;');

      // --- Create the Shadow DOM host element ---
      var host = document.createElement('div');
      host.id = config.PANEL_HOST_ID;

      host.style.cssText =
        'position:fixed !important;' +
        posCSS +
        'z-index:' + config.PANEL_Z_INDEX + ' !important;' +
        'display:block !important;' +
        'width:auto !important;' +
        'height:auto !important;' +
        'margin:0 !important;' +
        'padding:0 !important;' +
        'border:none !important;' +
        'background:transparent !important;';

      document.body.appendChild(host);

      // --- Attach Shadow DOM ---
      var shadow = host.attachShadow({ mode: 'open' });

      // --- Inject panel.css into the Shadow DOM ---
      try {
        var cssURL = chrome.runtime.getURL('panel.css');
        var response = await fetch(cssURL);
        var cssText = await response.text();
        var styleEl = document.createElement('style');
        styleEl.textContent = cssText;
        shadow.appendChild(styleEl);
      } catch (err) {
        console.error('[QA] Failed to load panel.css:', err);
      }

      // --- Build and append the panel ---
      var checklistState = (options && options.checklistState) || null;
      var panel = buildPanel(results, host, checklistState);
      shadow.appendChild(panel);

      // --- Set up drag behavior ---
      var header = panel.querySelector('.panel-header');
      setupDrag(header, host);
    },

    /**
     * Reads the current checklist checkbox states from the existing panel.
     * Returns an array of booleans (true = checked) by index.
     * Used to preserve checklist state across language switches.
     */
    getChecklistState: function () {
      var config = window.QA_QA_CONFIG;
      if (!config) return [];
      var host = document.getElementById(config.PANEL_HOST_ID);
      if (!host || !host.shadowRoot) return [];
      var checkboxes = host.shadowRoot.querySelectorAll('#tab-checklist input[type="checkbox"]');
      return Array.from(checkboxes).map(function (cb) { return cb.checked; });
    },

    /**
     * Returns checkbox states for MANUAL checklist items only (indices 0–N-1).
     * Manual items are always first in the checklist and fixed in number/order.
     * Used by handleToggle() on panel reopen: preserves the user's manual
     * tick-marks without risking an index-shift from changed auto-check items
     * (auto items can appear/disappear when the email DOM changes between scans).
     */
    getManualChecklistState: function () {
      var config = window.QA_QA_CONFIG;
      if (!config) return [];
      var host = document.getElementById(config.PANEL_HOST_ID);
      if (!host || !host.shadowRoot) return [];
      var checkboxes = host.shadowRoot.querySelectorAll('#tab-checklist input[type="checkbox"]');
      return Array.from(checkboxes)
        .slice(0, MANUAL_CHECK_KEYS.length)
        .map(function (cb) { return cb.checked; });
    },

    /**
     * Resets the dark mode toggle button to its inactive (off) state.
     * Called by content.js when dark mode is reset due to hashchange,
     * panel close, or other navigation events where the panel stays open
     * but the dark mode CSS has been removed from the page.
     */
    resetDarkToggle: function () {
      // Re-alias t so the tooltip text reflects the current language
      t = window.QAI18n.t;
      if (_darkToggleBtn) {
        _darkToggleBtn.classList.remove('panel-dark-toggle-active');
        _darkToggleBtn.setAttribute('title', t('dark_toggle_title_off'));
        _darkToggleBtn.setAttribute('aria-label', t('dark_toggle_title_off'));
      }
    },

    /**
     * Shows a brief auto-dismissing info toast inside the panel (3 s).
     * Used by content.js to surface simple one-line alerts, such as
     * "element is hidden" when the user tries to scroll to a hidden element.
     *
     * @param {string} msgKey — i18n key for the message to display
     */
    showInfoToast: function (msgKey) {
      t = window.QAI18n.t;
      var config = window.QA_QA_CONFIG;
      if (!config) return;
      var host = document.getElementById(config.PANEL_HOST_ID);
      if (!host || !host.shadowRoot) return;
      if (host.shadowRoot.querySelector('.qa-info-toast')) return; // duplicate guard
      var panel = host.shadowRoot.querySelector('.qa-qa-panel');
      if (!panel) return;
      var toast = document.createElement('div');
      toast.className = 'qa-info-toast';
      toast.textContent = t(msgKey);
      panel.appendChild(toast);
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 3000);
    },

    /**
     * Injects a toast notification at the bottom of the panel asking the user
     * to refresh after navigating to a different email in Gmail.
     * Called by content.js on hashchange when the panel is visible.
     */
    showToast: function () {
      // Re-alias t to pick up the current language at call time
      t = window.QAI18n.t;

      var config = window.QA_QA_CONFIG;
      if (!config) return;
      var host = document.getElementById(config.PANEL_HOST_ID);
      if (!host || !host.shadowRoot) return;

      // Prevent duplicate toasts
      if (host.shadowRoot.querySelector('.qa-toast')) return;

      var panel = host.shadowRoot.querySelector('.qa-qa-panel');
      if (!panel) return;

      var toast = document.createElement('div');
      toast.className = 'qa-toast';

      var msg = document.createElement('span');
      msg.className = 'qa-toast-msg';
      msg.textContent = t('toast_message');

      var cta = document.createElement('button');
      cta.className = 'qa-toast-cta';
      cta.textContent = t('toast_cta');

      cta.addEventListener('click', function () {
        // Prevent double-trigger while panel is being rebuilt
        toast.style.pointerEvents = 'none';
        document.dispatchEvent(new CustomEvent('qa-qa-refresh'));
        // Toast is removed naturally when create() destroys and rebuilds the host
      });

      toast.appendChild(msg);
      toast.appendChild(cta);
      panel.appendChild(toast);
    }
  };

  // ============================================================
  //  PANEL BUILDER
  // ============================================================
  function buildPanel(results, host, checklistState) {
    var panel = document.createElement('div');
    panel.className = 'qa-qa-panel';

    var i18n = window.QAI18n;
    panel.setAttribute('dir', i18n.isRTL() ? 'rtl' : 'ltr');
    panel.setAttribute('lang', i18n.getLang());

    panel.appendChild(buildHeader(host));
    panel.appendChild(buildSummaryBar(results));

    var tabContent = buildTabContent(results, checklistState);
    panel.appendChild(buildTabBar(tabContent));
    panel.appendChild(tabContent);

    return panel;
  }

  // ============================================================
  //  HEADER
  // ============================================================
  function buildHeader(host) {
    var header = document.createElement('div');
    header.className = 'panel-header';

    // Right side (in RTL) / Left side (in LTR): logo + title stack
    var titleSide = document.createElement('div');
    titleSide.className = 'panel-header-right';

    var logo = document.createElement('div');
    logo.className = 'panel-logo';
    logo.textContent = '🦊';

    var titleWrap = document.createElement('div');

    var title = document.createElement('div');
    title.className = 'panel-title';
    title.textContent = 'QA Assistant';

    var subtitle = document.createElement('div');
    subtitle.className = 'panel-subtitle';
    subtitle.textContent = t('panel_subtitle');

    titleWrap.appendChild(title);
    titleWrap.appendChild(subtitle);
    titleSide.appendChild(logo);
    titleSide.appendChild(titleWrap);

    // Language picker
    var langWrap = buildLangPicker();

    // Close button
    var closeBtn = document.createElement('button');
    closeBtn.className = 'panel-close';
    closeBtn.setAttribute('title', t('close_title'));
    closeBtn.setAttribute('aria-label', t('close_aria'));
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', function () {
      document.dispatchEvent(new CustomEvent('qa-qa-panel-closed'));
      host.style.display = 'none';
    });

    header.appendChild(titleSide);
    header.appendChild(langWrap);
    header.appendChild(buildDarkToggleBtn());
    header.appendChild(buildRefreshBtn());
    header.appendChild(closeBtn);

    return header;
  }

  // ============================================================
  //  LANGUAGE PICKER
  // ============================================================
  function buildLangPicker() {
    var i18n = window.QAI18n;

    var wrap = document.createElement('div');
    wrap.className = 'panel-lang-wrap';

    var btn = document.createElement('button');
    btn.className = 'panel-lang-btn';
    btn.textContent = '🌐';
    btn.setAttribute('title', t('lang_label'));
    btn.setAttribute('aria-label', t('lang_label'));

    var dropdown = document.createElement('div');
    dropdown.className = 'panel-lang-dropdown';
    dropdown.style.display = 'none';

    i18n.LANGUAGES.forEach(function (lang) {
      var option = document.createElement('button');
      option.className = 'panel-lang-option';
      if (lang.code === i18n.getLang()) {
        option.classList.add('panel-lang-option-active');
      }
      option.textContent = lang.label;
      option.dataset.lang = lang.code;

      option.addEventListener('click', function (e) {
        e.stopPropagation();
        i18n.setLang(lang.code);
        dropdown.style.display = 'none';
        document.dispatchEvent(new CustomEvent('qa-qa-lang-change'));
      });

      dropdown.appendChild(option);
    });

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      dropdown.style.display = dropdown.style.display === 'none' ? 'block' : 'none';
    });

    // Close dropdown on any click inside the panel (but outside the button)
    // This works because the panel click bubbles up after the button's stopPropagation
    wrap.addEventListener('focusout', function () {
      setTimeout(function () { dropdown.style.display = 'none'; }, 150);
    });

    wrap.appendChild(btn);
    wrap.appendChild(dropdown);
    return wrap;
  }

  // ============================================================
  //  REFRESH BUTTON
  // ============================================================
  function buildRefreshBtn() {
    var btn = document.createElement('button');
    btn.className = 'panel-refresh-btn';
    btn.setAttribute('title', t('refresh_label'));
    btn.setAttribute('aria-label', t('refresh_label'));
    btn.textContent = '↻';

    btn.addEventListener('click', function () {
      btn.classList.add('panel-refresh-spinning');
      // Delay the refresh until the spin animation has nearly completed (~500ms).
      // If we dispatch immediately, create() → existing.remove() destroys the host
      // before a single frame renders, making the animation invisible to the user.
      // The 450ms delay also gives Gmail extra time to render the new email's DOM.
      setTimeout(function () {
        document.dispatchEvent(new CustomEvent('qa-qa-refresh'));
        // No need to remove the spinning class — the button is destroyed by create().
      }, 450);
    });

    return btn;
  }

  // ============================================================
  //  DARK MODE TOGGLE BUTTON
  // ============================================================
  function buildDarkToggleBtn() {
    var btn = document.createElement('button');
    btn.className = 'panel-dark-toggle-btn';
    btn.setAttribute('title', t('dark_toggle_title_off'));
    btn.setAttribute('aria-label', t('dark_toggle_title_off'));
    btn.textContent = '🌙';

    btn.addEventListener('click', function (e) {
      e.stopPropagation(); // prevent header drag hijack on click
      var isActive = btn.classList.toggle('panel-dark-toggle-active');
      var titleKey = isActive ? 'dark_toggle_title_on' : 'dark_toggle_title_off';
      btn.setAttribute('title', t(titleKey));
      btn.setAttribute('aria-label', t(titleKey));
      document.dispatchEvent(new CustomEvent('qa-qa-dark-toggle', { detail: { active: isActive } }));
    });

    _darkToggleBtn = btn;
    return btn;
  }

  // ============================================================
  //  SUMMARY BAR
  // ============================================================
  function buildSummaryBar(results) {
    var counts = { pass: 0, warn: 0, fail: 0 };
    results.forEach(function (r) {
      if (r.status in counts) counts[r.status]++;
    });

    var bar = document.createElement('div');
    bar.className = 'summary-bar';

    bar.appendChild(makeChip(t('summary_pass', { count: counts.pass }), 'summary-chip-pass'));
    bar.appendChild(makeChip(t('summary_warn', { count: counts.warn }), 'summary-chip-warn'));
    bar.appendChild(makeChip(t('summary_fail', { count: counts.fail }), 'summary-chip-fail'));

    return bar;
  }

  function makeChip(label, cssClass) {
    var chip = document.createElement('span');
    chip.className = 'summary-chip ' + cssClass;
    chip.textContent = label;
    return chip;
  }

  // ============================================================
  //  TAB BAR
  // ============================================================
  function buildTabBar(tabContent) {
    var bar = document.createElement('div');
    bar.className = 'tab-bar';

    var overviewPane = tabContent.querySelector('#tab-overview');
    var checklistPane = tabContent.querySelector('#tab-checklist');

    var btnOverview = document.createElement('button');
    btnOverview.className = 'tab-btn tab-active';
    btnOverview.textContent = t('tab_overview');

    var btnChecklist = document.createElement('button');
    btnChecklist.className = 'tab-btn';
    btnChecklist.textContent = t('tab_checklist');

    btnOverview.addEventListener('click', function () {
      btnOverview.classList.add('tab-active');
      btnChecklist.classList.remove('tab-active');
      overviewPane.classList.add('tab-pane-visible');
      checklistPane.classList.remove('tab-pane-visible');
    });

    btnChecklist.addEventListener('click', function () {
      btnChecklist.classList.add('tab-active');
      btnOverview.classList.remove('tab-active');
      checklistPane.classList.add('tab-pane-visible');
      overviewPane.classList.remove('tab-pane-visible');
    });

    bar.appendChild(btnOverview);
    bar.appendChild(btnChecklist);
    return bar;
  }

  // ============================================================
  //  TAB CONTENT WRAPPER
  // ============================================================
  function buildTabContent(results, checklistState) {
    var content = document.createElement('div');
    content.className = 'tab-content';

    // Pane 1: Overview (existing results list + disclaimer)
    var overviewPane = document.createElement('div');
    overviewPane.className = 'tab-pane tab-pane-visible';
    overviewPane.id = 'tab-overview';
    overviewPane.appendChild(buildResultsList(results));
    overviewPane.appendChild(buildDisclaimer());

    // Pane 2: Checklist (only warn/fail, all sub-items, checkboxes)
    var checklistPane = document.createElement('div');
    checklistPane.className = 'tab-pane';
    checklistPane.id = 'tab-checklist';
    checklistPane.appendChild(buildChecklist(results, checklistState));

    content.appendChild(overviewPane);
    content.appendChild(checklistPane);

    // ── State-restore sync: apply overview strikethrough for any items that
    //    were already checked when the panel rebuilt (e.g. after a language switch).
    //    Both panes are now siblings inside `content` so a single querySelector
    //    on `content` can reach overview <li>s from checklist label attributes.
    var preCheckedLabels = content.querySelectorAll(
      '.checklist-item[data-checklist-error-id], .checklist-item[data-checklist-sys-id]'
    );
    preCheckedLabels.forEach(function (lbl) {
      var cb = lbl.querySelector('input[type="checkbox"]');
      if (!cb || !cb.checked) return;
      var overviewSelector = lbl.hasAttribute('data-checklist-error-id')
        ? '[data-overview-error-id="' + lbl.getAttribute('data-checklist-error-id') + '"]'
        : '[data-overview-sys-id="' + lbl.getAttribute('data-checklist-sys-id') + '"]';
      var overviewEl = content.querySelector(overviewSelector);
      if (overviewEl) overviewEl.classList.add('overview-item-resolved');
    });

    return content;
  }

  // ============================================================
  //  RESULTS LIST
  // ============================================================
  function buildResultsList(results) {
    var container = document.createElement('div');
    container.className = 'results-list';

    results.forEach(function (result) {
      container.appendChild(buildResultItem(result));
    });

    return container;
  }

  function buildResultItem(result) {
    var item = document.createElement('div');
    item.className = 'result-item ' + (STATUS_MAP[result.status] || STATUS_MAP.fail).cssClass;

    // Header row: icon + name
    var headerRow = document.createElement('div');
    headerRow.className = 'result-header';

    var icon = document.createElement('span');
    icon.className = 'result-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = (STATUS_MAP[result.status] || STATUS_MAP.fail).icon;

    var name = document.createElement('span');
    name.className = 'result-name';
    name.textContent = result.name;

    headerRow.appendChild(icon);
    headerRow.appendChild(name);
    item.appendChild(headerRow);

    // Detail message
    if (result.detail) {
      var detail = document.createElement('div');
      detail.className = 'result-detail';
      if (result._isHTML) {
        detail.innerHTML = result.detail;
      } else {
        detail.textContent = result.detail;
      }
      item.appendChild(detail);
    }

    // Sub-items (list of bad links, missing UTMs, etc.)
    if (result.items && result.items.length > 0) {
      item.appendChild(buildSubItems(result.items));
    }

    return item;
  }

  function buildSubItems(items) {
    var MAX_SHOWN = 10;
    var ul = document.createElement('ul');
    ul.className = 'result-subitems';

    var shown = items.slice(0, MAX_SHOWN);
    shown.forEach(function (sub) {
      var li = document.createElement('li');

      // Stamp a linking attribute so the checklist change handler can query
      // this exact row and toggle .overview-item-resolved on it.
      if (sub._errorId) {
        li.setAttribute('data-overview-error-id', sub._errorId);
      } else if (sub._sysId) {
        li.setAttribute('data-overview-sys-id', sub._sysId);
      }

      var textSpan = document.createElement('span');
      textSpan.className = 'subitem-text';
      var formatted = formatSubItem(sub);
      textSpan.textContent = formatted;
      textSpan.setAttribute('title', formatted); // full text on hover tooltip

      li.appendChild(textSpan);

      if (sub._url) {
        li.appendChild(makeSubItemCopyBtn(sub._url));
      }
      if (sub._errorId) {
        li.appendChild(makeFocusBtn(sub._errorId, 'subitem-focus-btn'));
      }

      ul.appendChild(li);
    });

    if (items.length > MAX_SHOWN) {
      var more = document.createElement('li');
      more.className = 'more-items';
      more.textContent = t('more_items', { count: items.length - MAX_SHOWN });
      ul.appendChild(more);
    }

    return ul;
  }

  /**
   * Formats a sub-item object into a readable string.
   */
  function formatSubItem(sub) {
    if (sub.missing !== undefined) {
      var label = sub.text || sub.href || '';
      return t('sub_missing', { label: label, missing: sub.missing });
    }

    if (sub.problem !== undefined) {
      var label = sub.text || sub.src || '';
      return t('sub_problem', { label: label, problem: sub.problem });
    }

    return JSON.stringify(sub);
  }

  // ============================================================
  //  DISCLAIMER FOOTER
  // ============================================================
  function buildDisclaimer() {
    var footer = document.createElement('div');
    footer.className = 'disclaimer';
    footer.textContent = t('disclaimer');
    return footer;
  }

  // ============================================================
  //  CHECKLIST (TO-DO TAB)
  // ============================================================

  function buildAreaHeader(title) {
    var el = document.createElement('div');
    el.className = 'checklist-area-header';
    el.textContent = title;
    return el;
  }

  function buildChecklist(results, checklistState) {
    // flex column so margin-top:auto on the cheer footer pushes it to the bottom
    var container = document.createElement('div');
    container.style.cssText = 'display:flex; flex-direction:column; min-height:100%;';

    var checkboxIndex = 0;

    // ── Area 1: Manual system checks (always shown first) ──
    container.appendChild(buildAreaHeader(t('area_manual')));

    MANUAL_CHECK_KEYS.forEach(function (check) {
      var item = makeChecklistItem(t(check.text), t(check.hint));
      if (checklistState && checklistState[checkboxIndex]) {
        var cb = item.querySelector('input[type="checkbox"]');
        if (cb) {
          cb.checked = true;
          item.classList.add('checklist-item-done');
        }
      }
      checkboxIndex++;
      container.appendChild(item);
    });

    // ── Area 2: Automated errors ──
    container.appendChild(buildAreaHeader(t('area_auto')));

    var actionable = results.filter(function (r) { return r.status === 'fail' || r.status === 'warn'; });

    if (actionable.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'checklist-empty';
      empty.textContent = t('checklist_empty');
      container.appendChild(empty);
    } else {
      actionable.forEach(function (result) {
        var statusInfo = STATUS_MAP[result.status] || STATUS_MAP.fail;

        // Section header for this check group
        var sectionHeader = document.createElement('div');
        sectionHeader.className = 'checklist-section-header';
        sectionHeader.textContent = statusInfo.icon + ' ' + result.name;
        container.appendChild(sectionHeader);

        if (result.items && result.items.length > 0) {
          // One checkbox per sub-item — no cap (unlike overview tab's MAX_SHOWN=10)
          result.items.forEach(function (sub) {
            var item = makeChecklistItem(formatSubItem(sub), undefined, sub._url, sub._errorId, sub._sysId);
            if (checklistState && checklistState[checkboxIndex]) {
              var cb = item.querySelector('input[type="checkbox"]');
              if (cb) {
                cb.checked = true;
                item.classList.add('checklist-item-done');
                // Synchronously fire the resolved event so the DOM highlight is
                // hidden immediately when state is restored (e.g. after a language
                // switch), matching what the user saw before the panel rebuilt.
                if (sub._errorId) {
                  document.dispatchEvent(new CustomEvent('qa-qa-item-resolved', {
                    detail: { errorId: sub._errorId, resolved: true }
                  }));
                }
              }
            }
            checkboxIndex++;
            container.appendChild(item);
          });
        } else {
          // Single checkbox for the whole check
          var item = makeChecklistItem(result.detail || result.name);
          if (checklistState && checklistState[checkboxIndex]) {
            var cb = item.querySelector('input[type="checkbox"]');
            if (cb) {
              cb.checked = true;
              item.classList.add('checklist-item-done');
            }
          }
          checkboxIndex++;
          container.appendChild(item);
        }
      });
    }

    // ── Cheer footer — always last, pushed to bottom by flex margin ──
    var cheer = document.createElement('div');
    cheer.className = 'checklist-cheer-footer';
    cheer.textContent = t('checklist_cheer');
    container.appendChild(cheer);

    return container;
  }

  /**
   * Creates a checkbox row for the checklist.
   * @param {string} text      — main label text
   * @param {string} [hint]    — optional smaller hint line below the label
   * @param {string} [url]     — if provided, a copy button (⧉) is shown next to the text
   * @param {string} [errorId] — if provided, a focus button (👁) is shown; also links to
   *                             the corresponding overview <li> via data-overview-error-id
   * @param {string} [sysId]   — fallback link key when no errorId exists (future-proofing)
   */
  function makeChecklistItem(text, hint, url, errorId, sysId) {
    var label = document.createElement('label');
    label.className = 'checklist-item';

    // Stamp a linking key on the label so buildTabContent can find this row
    // by attribute when doing the initial state-restore sync pass.
    if (errorId) {
      label.setAttribute('data-checklist-error-id', errorId);
    } else if (sysId) {
      label.setAttribute('data-checklist-sys-id', sysId);
    }

    var checkbox = document.createElement('input');
    checkbox.type = 'checkbox';

    // Outer wrapper — plain block div; hint falls below the text+button row
    var textWrap = document.createElement('div');
    textWrap.className = 'checklist-item-textwrap';

    // Inner flex row — text span + optional copy button side by side
    var textRow = document.createElement('div');
    textRow.className = 'checklist-item-textrow';

    var span = document.createElement('span');
    span.textContent = text;
    textRow.appendChild(span);

    if (url) {
      var copyBtn = document.createElement('button');
      copyBtn.className = 'checklist-copy-btn';
      copyBtn.textContent = '⧉';
      copyBtn.setAttribute('title', url);
      copyBtn.setAttribute('aria-label', t('copy_url'));
      var origText = copyBtn.textContent;
      copyBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        e.preventDefault(); // CRITICAL: prevents checkbox toggle (button is inside <label>)
        copyToClipboard(url, copyBtn, origText);
      });
      textRow.appendChild(copyBtn);
    }

    if (errorId) {
      textRow.appendChild(makeFocusBtn(errorId, 'checklist-focus-btn'));
    }

    textWrap.appendChild(textRow);

    if (hint) {
      var hintEl = document.createElement('span');
      hintEl.className = 'checklist-item-hint';
      hintEl.textContent = hint;
      textWrap.appendChild(hintEl);
    }

    checkbox.addEventListener('change', function () {
      label.classList.toggle('checklist-item-done', checkbox.checked);

      // Sync the corresponding overview tab row: toggle strikethrough class.
      // label.getRootNode() returns the ShadowRoot once the panel is in the DOM
      // (change events only fire after attachment, so this is always valid).
      var root = label.getRootNode();
      if (root && root.querySelector) {
        var overviewSelector = errorId
          ? '[data-overview-error-id="' + errorId + '"]'
          : sysId
            ? '[data-overview-sys-id="' + sysId + '"]'
            : null;
        if (overviewSelector) {
          var overviewEl = root.querySelector(overviewSelector);
          if (overviewEl) {
            overviewEl.classList.toggle('overview-item-resolved', checkbox.checked);
          }
        }
      }

      // Dispatch to content.js for DOM highlight sync (hide/restore red border)
      if (errorId) {
        document.dispatchEvent(new CustomEvent('qa-qa-item-resolved', {
          detail: { errorId: errorId, resolved: checkbox.checked }
        }));
      }
    });

    label.appendChild(checkbox);
    label.appendChild(textWrap);
    return label;
  }

  // ============================================================
  //  DRAG BEHAVIOR
  // ============================================================
  function setupDrag(header, host) {
    var isDragging = false;
    var dragStartX = 0;
    var dragStartY = 0;
    var hostStartLeft = 0;
    var hostStartTop = 0;

    header.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;

      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;

      var rect = host.getBoundingClientRect();
      hostStartLeft = rect.left;
      hostStartTop = rect.top;

      host.style.right = 'auto';
      host.style.left = hostStartLeft + 'px';
      host.style.top = hostStartTop + 'px';

      e.preventDefault();
    });

    document.addEventListener('mousemove', function (e) {
      if (!isDragging) return;

      var dx = e.clientX - dragStartX;
      var dy = e.clientY - dragStartY;

      var newLeft = hostStartLeft + dx;
      var newTop = hostStartTop + dy;

      var panelWidth = host.offsetWidth || 420;
      var panelHeight = host.offsetHeight || 300;
      newLeft = Math.max(0, Math.min(window.innerWidth - panelWidth, newLeft));
      newTop = Math.max(0, Math.min(window.innerHeight - panelHeight, newTop));

      host.style.left = newLeft + 'px';
      host.style.top = newTop + 'px';
    });

    document.addEventListener('mouseup', function () {
      if (isDragging) {
        isDragging = false;
        var savedLeft = parseFloat(host.style.left);
        var savedTop  = parseFloat(host.style.top);
        if (!isNaN(savedLeft) && !isNaN(savedTop)) {
          chrome.storage.local.set({ qa_qa_pos: { left: savedLeft, top: savedTop } });
        }
      }
    });
  }

})();
