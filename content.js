/**
 * QA Gmail QA Assistant - Content Script
 * ==========================================
 *
 * This script is injected into Gmail pages by the manifest.
 * It runs in an "isolated world" — it can access the Gmail DOM but
 * NOT Gmail's own JavaScript variables or functions.
 *
 * Responsibilities:
 *  1. Listen for toggle messages from background.js.
 *  2. When triggered, run all 7 QA checks against the open email.
 *  3. Pass the structured results to panel.js for rendering.
 *
 * Relies on:
 *  - window.QAI18n       (set by i18n.js, loaded before this file)
 *  - window.QA_QA_CONFIG  (set by config.js, loaded before this file)
 *  - window.QAQAPanel     (set by panel.js, loaded after this file)
 *
 * IMPORTANT: The message listener MUST be registered synchronously at
 * the top level so it is active immediately when the script is injected.
 */

(function () {
  'use strict';

  // Aliases for the i18n translation functions
  var t = window.QAI18n.t;
  var tHTML = window.QAI18n.tHTML;

  // ============================================================
  //  MODULE STATE
  // ============================================================

  // Stores last check results so highlights survive toggle cycles.
  var _lastResults = null;

  // Re-entrancy guard — prevents duplicate panels from double-clicks
  // on the toolbar icon while the async handleToggle() is in-flight.
  var _isToggling = false;

  // Tracks whether the dark mode CSS is currently injected into document.head.
  var _darkModeActive = false;

  // ============================================================
  //  REFRESH HELPER
  //  Called by the qa-qa-refresh CustomEvent (↻ button + toast CTA).
  //  Performs a full re-scan and panel rebuild with NO checklist state
  //  (intentional reset — the user is starting a fresh QA run).
  // ============================================================
  function doRefresh() {
    var config = window.QA_QA_CONFIG;
    if (!config) return;

    // Re-alias in case language changed since last scan
    t = window.QAI18n.t;
    tHTML = window.QAI18n.tHTML;

    // Clear isolation mode and dark mode before rebuild
    exitIsolationMode();
    removeDarkMode(config);
    clearHighlights(_lastResults);
    _lastResults = runAllChecks(config);

    if (typeof window.QAQAPanel !== 'undefined') {
      window.QAQAPanel.create(_lastResults); // no checklistState → checklist resets
      applyHighlights(_lastResults);
    }
  }

  // ============================================================
  //  HIGHLIGHT CONSTANTS & FUNCTIONS
  // ============================================================

  var HIGHLIGHT_ATTR  = 'data-qa-highlight';
  var ERROR_ID_ATTR   = 'data-qa-error-id';
  var DIMMED_ATTR     = 'data-qa-dimmed';
  var RESOLVED_ATTR   = 'data-qa-resolved';
  var _errorIdCounter    = 0;
  var _activeIsolationId = null;

  /**
   * Walks up the DOM to find the nearest visible container element
   * (td, th, or sized div) for applying the highlight border.
   */
  function getHighlightTarget(el) {
    var target = el;
    while (target && target.tagName && target !== document.body) {
      var tag = target.tagName.toUpperCase();
      if (tag === 'TD' || tag === 'TH') return target;
      if (tag === 'DIV' || tag === 'FIGURE' || tag === 'SECTION') {
        var cs = window.getComputedStyle(target);
        if (cs.display !== 'inline' && target.offsetWidth > 0 && target.offsetHeight > 0) {
          return target;
        }
      }
      target = target.parentElement;
    }
    return el;
  }

  function highlightElement(el) {
    var target = getHighlightTarget(el);
    if (!target || !target.style) return;
    if (!target.hasAttribute(HIGHLIGHT_ATTR)) {
      target.setAttribute(HIGHLIGHT_ATTR, target.style.border || '');
    }
    // Copy error ID from the original element to the highlight target so that
    // panel focus events can locate the bordered container by ID.
    var errorId = el.getAttribute && el.getAttribute(ERROR_ID_ATTR);
    if (errorId && !target.hasAttribute(ERROR_ID_ATTR)) {
      target.setAttribute(ERROR_ID_ATTR, errorId);
    }
    target.style.setProperty('border', '3px solid #dc2626', 'important');
  }

  function unhighlightElement(el) {
    // Clean up error ID from the original element (img/a/etc.)
    if (el && el.removeAttribute) el.removeAttribute(ERROR_ID_ATTR);
    var target = getHighlightTarget(el);
    if (!target || !target.style) return;
    var original = target.getAttribute(HIGHLIGHT_ATTR);
    if (original !== null) {
      target.style.border = original;
      target.removeAttribute(HIGHLIGHT_ATTR);
      target.removeAttribute(ERROR_ID_ATTR);
    }
  }

  function applyHighlights(results) {
    if (!results) return;
    results.forEach(function (result) {
      var elements = result._elements;
      if (!elements || !elements.length) return;
      elements.forEach(function (el) {
        highlightElement(el);
      });
    });
  }

  function clearHighlights(results) {
    if (!results) return;
    results.forEach(function (result) {
      var elements = result._elements;
      if (!elements || !elements.length) return;
      elements.forEach(function (el) {
        unhighlightElement(el);
      });
    });
  }

  // ============================================================
  //  DARK MODE TESTER HELPERS
  //  applyDarkMode / removeDarkMode / resetDarkMode
  // ============================================================

  /**
   * Injects a <style> tag into document.head that forces the email body
   * to a dark background (#1a1a1a) with light text.
   *
   * `:not([data-qa-highlight])` preserves the original background on
   * elements already highlighted by the extension (red border), making
   * them appear as bright "islands" in the dark surroundings — even more
   * visible than on a white background.
   *
   * Links get a distinct blue (#8ab4f8) so they remain distinguishable
   * from plain light text (#e0e0e0).
   *
   * NOTE: Gmail sometimes renders very long / clipped emails inside an
   * <iframe> ("View entire message"). Styles injected into document.head
   * do NOT affect iframe content — this is a known MVP limitation.
   * TODO: if iframe support is ever needed, detect and inject into the
   * iframe's own document as well.
   */
  function applyDarkMode(config) {
    if (document.getElementById(config.DARK_MODE_STYLE_ID)) return; // guard: already applied

    var style = document.createElement('style');
    style.id = config.DARK_MODE_STYLE_ID;
    // JS comments must stay OUTSIDE the CSS string — // is not valid CSS syntax
    // and would break the browser's CSS parser. CSS comments use /* ... */.
    style.textContent = [
      'div.a3s.aiL,',
      'div.a3s,',
      'div.a3s.aiL *:not([data-qa-highlight]),',
      'div.a3s *:not([data-qa-highlight]) {',
      '  background-color: #1a1a1a !important;',
      '  color: #e0e0e0 !important;',
      '}',
      '/* Links: keep distinguishable from plain text */',
      'div.a3s.aiL a:not([data-qa-highlight]),',
      'div.a3s a:not([data-qa-highlight]) {',
      '  color: #8ab4f8 !important;',
      '}'
    ].join('\n');
    document.head.appendChild(style);
    _darkModeActive = true;
  }

  /**
   * Removes the dark mode <style> tag from document.head.
   * Safe to call when dark mode is already off (no-op).
   */
  function removeDarkMode(config) {
    var style = document.getElementById(config.DARK_MODE_STYLE_ID);
    if (style) style.remove();
    _darkModeActive = false;
  }

  /**
   * Removes dark mode CSS AND resets the toggle button to its off state.
   * Use this when the panel stays open (hashchange, close) so the button
   * visual stays in sync with the removed CSS.
   * On refresh / lang-change the panel rebuilds (button always resets to
   * off automatically) — calling removeDarkMode(config) alone is sufficient
   * in those cases, but calling resetDarkMode() is harmless.
   */
  function resetDarkMode() {
    var config = window.QA_QA_CONFIG;
    if (!config) return;
    removeDarkMode(config);
    if (typeof window.QAQAPanel !== 'undefined' && window.QAQAPanel.resetDarkToggle) {
      window.QAQAPanel.resetDarkToggle();
    }
  }

  // ============================================================
  //  FOCUS / ISOLATION MODE HELPERS
  // ============================================================

  /**
   * Returns true if the element is visible on screen (has non-zero size and
   * is not hidden via CSS). Used before scrollIntoView to guard against
   * invisible elements (e.g. off-screen containers, display:none wrappers).
   */
  function isElementVisible(el) {
    if (!el) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    var cs = window.getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0;
  }

  /**
   * Enters isolation mode: makes all highlighted elements EXCEPT the focused
   * one visually recede by setting border-color to transparent.
   *
   * Uses border-color (longhand) rather than removing the border entirely:
   * - border-color !important declared after the border !important shorthand
   *   correctly overrides the color component (CSS longhand wins over shorthand).
   * - On exit, removeProperty('border-color') lets the original shorthand
   *   color reassert — no hardcoded #dc2626 needed in the restore step.
   * - Dark mode is unaffected: dimmed elements keep data-qa-highlight,
   *   so they remain excluded from the dark background stylesheet rule.
   */
  function enterIsolationMode(errorId) {
    var all = document.querySelectorAll('[' + HIGHLIGHT_ATTR + ']');
    all.forEach(function(el) {
      if (el.getAttribute(ERROR_ID_ATTR) !== errorId) {
        el.style.setProperty('border-color', 'transparent', 'important');
        el.setAttribute(DIMMED_ATTR, '');
      }
    });
    _activeIsolationId = errorId;
  }

  /**
   * Exits isolation mode: restores the full red border on all dimmed elements
   * by explicitly re-setting the border shorthand. Using removeProperty('border-color')
   * is NOT safe here — the browser falls back to the current text color (black in
   * light mode, white in dark mode) instead of the shorthand color. Setting the
   * full border directly avoids that fallback entirely.
   *
   * Resolved elements (data-qa-resolved) are skipped: the user has checked
   * that error off in the checklist, so the border should stay hidden even after
   * exiting isolation mode. The resolved state takes visual precedence.
   */
  function exitIsolationMode() {
    var dimmed = document.querySelectorAll('[' + DIMMED_ATTR + ']');
    dimmed.forEach(function(el) {
      el.removeAttribute(DIMMED_ATTR);
      if (!el.hasAttribute(RESOLVED_ATTR)) {
        el.style.setProperty('border', '3px solid #dc2626', 'important');
      }
    });
    _activeIsolationId = null;
  }

  // ============================================================
  //  MESSAGE LISTENER
  //  Receives 'qa-qa-toggle' from background.js (icon click).
  // ============================================================
  chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
    if (message.action === 'qa-qa-toggle') {
      console.log('[QA] Toggle message received ✓');
      handleToggle();
    }
    return false;
  });

  // Dark mode toggle listener — injects or removes the dark mode <style> tag
  document.addEventListener('qa-qa-dark-toggle', function (e) {
    var config = window.QA_QA_CONFIG;
    if (!config) return;
    if (e.detail && e.detail.active) {
      applyDarkMode(config);
    } else {
      removeDarkMode(config);
    }
  });

  // Focus scroll listener — scrolls to the highlighted element in the email body
  document.addEventListener('qa-qa-focus-scroll', function (e) {
    var errorId = e.detail && e.detail.errorId;
    if (!errorId) return;
    var el = document.querySelector('[' + ERROR_ID_ATTR + '="' + errorId + '"]');
    if (!el) return;
    if (!isElementVisible(el)) {
      if (typeof window.QAQAPanel !== 'undefined' && window.QAQAPanel.showInfoToast) {
        window.QAQAPanel.showInfoToast('element_hidden');
      }
      return;
    }
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  // Focus hover listener — enters/exits isolation mode (dims other highlights)
  // Race condition guard: mouseleave sends its own errorId (not null).
  // We only exit if the leaving ID matches the currently active one,
  // preventing a fast A→B hover from killing B's isolation via A's mouseleave.
  document.addEventListener('qa-qa-focus-hover', function (e) {
    var errorId  = e.detail && e.detail.errorId;
    var isActive = e.detail && e.detail.active;
    if (isActive) {
      enterIsolationMode(errorId);
    } else {
      if (errorId === _activeIsolationId) {
        exitIsolationMode();
      }
    }
  });

  // Item-resolved listener — hides or restores a highlight border when the
  // user checks/unchecks a checklist item that has an associated DOM element.
  // Does NOT remove data-qa-error-id so the 👁 focus button still works.
  // Respects isolation mode: unchecking an item that is currently dimmed keeps
  // the border transparent (isolation takes visual precedence over resolution).
  document.addEventListener('qa-qa-item-resolved', function (e) {
    var errorId  = e.detail && e.detail.errorId;
    var resolved = e.detail && e.detail.resolved;
    if (!errorId) return;
    var el = document.querySelector('[' + ERROR_ID_ATTR + '="' + errorId + '"]');
    if (!el) return;
    if (resolved) {
      el.setAttribute(RESOLVED_ATTR, 'true');
      el.style.setProperty('border-color', 'transparent', 'important');
    } else {
      el.removeAttribute(RESOLVED_ATTR);
      // Only restore red border if isolation mode is not currently hiding it.
      if (!el.hasAttribute(DIMMED_ATTR)) {
        el.style.setProperty('border', '3px solid #dc2626', 'important');
      }
    }
  });

  // Panel close button listener — clears highlights and resets dark mode
  document.addEventListener('qa-qa-panel-closed', function () {
    exitIsolationMode();
    clearHighlights(_lastResults);
    resetDarkMode();
  });

  // Refresh listener — triggered by the ↻ header button or the toast CTA.
  // Fully re-scans and rebuilds the panel with no checklist state (intentional reset).
  document.addEventListener('qa-qa-refresh', function () {
    doRefresh();
  });

  // Hash-change listener — Gmail changes the URL hash when the user navigates between emails.
  // If the panel is open and visible, show a toast prompting the user to refresh.
  window.addEventListener('hashchange', function () {
    var config = window.QA_QA_CONFIG;
    if (!config) return;

    var host = document.getElementById(config.PANEL_HOST_ID);
    if (!host || host.style.display === 'none') return;

    // Exit isolation mode and reset dark mode when navigating to a different email.
    // The panel stays open so we must reset the button states too.
    exitIsolationMode();
    resetDarkMode();

    if (typeof window.QAQAPanel !== 'undefined') {
      window.QAQAPanel.showToast();
    }
  });

  // Language change listener — rebuild panel with new language, preserving checklist state
  document.addEventListener('qa-qa-lang-change', function () {
    var config = window.QA_QA_CONFIG;
    if (!config) return;

    // Re-alias t/tHTML to pick up the new language
    t = window.QAI18n.t;
    tHTML = window.QAI18n.tHTML;

    // Save checklist checkbox state BEFORE rebuilding
    var checklistState = window.QAQAPanel.getChecklistState();

    // Clear isolation mode and dark mode before rebuild
    exitIsolationMode();
    removeDarkMode(config);
    clearHighlights(_lastResults);
    _lastResults = runAllChecks(config);

    if (typeof window.QAQAPanel !== 'undefined') {
      window.QAQAPanel.create(_lastResults, { checklistState: checklistState });
      applyHighlights(_lastResults);
    }
  });

  // ============================================================
  //  TOGGLE HANDLER
  // ============================================================
  async function handleToggle() {
    if (_isToggling) return;
    _isToggling = true;

    try {
      var config = window.QA_QA_CONFIG;

      if (!config) {
        console.error('[QA] config.js not loaded. Cannot run QA checks.');
        return;
      }

      // Load saved language preference before anything else
      await window.QAI18n.loadLang();

      // Re-alias after language load
      t = window.QAI18n.t;
      tHTML = window.QAI18n.tHTML;

      var existingHost = document.getElementById(config.PANEL_HOST_ID);

      if (existingHost) {
        var isHidden = existingHost.style.display === 'none';
        if (isHidden) {
          // Preserve MANUAL checklist states only (indices 0–6, always fixed-order).
          // Auto item states reset on rescan — their indices shift if an error
          // disappears, so restoring them by index would assign the wrong state.
          var manualState = (typeof window.QAQAPanel !== 'undefined')
            ? window.QAQAPanel.getManualChecklistState()
            : null;
          clearHighlights(_lastResults);
          // Make the host visible BEFORE calling create() so that
          // getBoundingClientRect() returns the correct panel coordinates.
          // A display:none element returns {0,0,0,0} — create() would capture
          // that as the in-session position and rebuild the panel at (0, 0).
          existingHost.style.display = 'block';
          _lastResults = runAllChecks(config);
          if (typeof window.QAQAPanel !== 'undefined') {
            window.QAQAPanel.create(_lastResults, { checklistState: manualState });
            applyHighlights(_lastResults);
          }
        } else {
          exitIsolationMode();
          clearHighlights(_lastResults);
          existingHost.style.display = 'none';
        }
        return;
      }

      _lastResults = runAllChecks(config);

      if (typeof window.QAQAPanel !== 'undefined') {
        window.QAQAPanel.create(_lastResults);
        applyHighlights(_lastResults);
      } else {
        console.error('[QA] panel.js not loaded. Cannot render results.');
      }
    } finally {
      _isToggling = false;
    }
  }

  // ============================================================
  //  CHECK ORCHESTRATOR
  // ============================================================
  function runAllChecks(config) {
    _errorIdCounter = 0; // Fresh IDs for each scan cycle
    var results = [];

    results.push(checkSubject(config));

    var bodyResult = checkBody(config);
    results.push(bodyResult);

    var bodyElement = bodyResult._bodyElement;

    // checkTags runs BEFORE the bodyElement if/else block because it handles
    // the missing-body case internally (still scans subject when body is null).
    results.push(checkTags(config, bodyElement));

    if (bodyElement) {
      results.push(checkUTM(config, bodyElement));
      results.push(checkLinks(config, bodyElement));
      results.push(checkImageAlts(config, bodyElement));
      results.push(checkImageLinks(config, bodyElement));
    } else {
      var skippedMsg = t('skip_no_body');
      results.push(makeResult(t('check_utm_skipped'), 'fail', skippedMsg));
      results.push(makeResult(t('check_links'), 'fail', skippedMsg));
      results.push(makeResult(t('check_alts'), 'fail', skippedMsg));
      results.push(makeResult(t('check_img_links'), 'fail', skippedMsg));
    }

    return results;
  }

  // ============================================================
  //  RESULT FACTORY
  // ============================================================
  function makeResult(name, status, detail, items, isHTML) {
    return {
      name: name,
      status: status,
      detail: detail,
      items: items || [],
      _isHTML: !!isHTML
    };
  }

  // ============================================================
  //  CHECK 1: SUBJECT LINE
  // ============================================================
  function checkSubject(config) {
    var el = document.querySelector(config.SUBJECT_SELECTOR);

    if (!el) {
      return makeResult(
        t('check_subject'),
        'fail',
        tHTML('subject_not_found', { selector: config.SUBJECT_SELECTOR }),
        [],
        true
      );
    }

    var text = el.textContent.trim();

    if (!text) {
      var errorId = 'qa-err-' + (++_errorIdCounter);
      el.setAttribute(ERROR_ID_ATTR, errorId);
      var result = makeResult(
        t('check_subject'),
        'fail',
        t('subject_empty'),
        [{
          text: t('tags_loc_subject'),
          problem: t('subject_empty'),
          _errorId: errorId
        }]
      );
      result._elements = [el];
      return result;
    }

    if (!text.includes(config.REQUIRED_SUBJECT_TEXT)) {
      var errorId = 'qa-err-' + (++_errorIdCounter);
      el.setAttribute(ERROR_ID_ATTR, errorId);
      var result = makeResult(
        t('check_subject'),
        'fail',
        tHTML('subject_missing_word', { word: config.REQUIRED_SUBJECT_TEXT, found: text }),
        [{
          text: t('tags_loc_subject'),
          problem: t('subject_missing_word', { word: config.REQUIRED_SUBJECT_TEXT, found: text }),
          _errorId: errorId
        }],
        true
      );
      result._elements = [el];
      return result;
    }

    return makeResult(
      t('check_subject'),
      'pass',
      tHTML('subject_pass', { word: config.REQUIRED_SUBJECT_TEXT, found: text }),
      [],
      true
    );
  }

  // ============================================================
  //  CHECK 2: EMAIL BODY CONTAINER
  // ============================================================
  function checkBody(config) {
    var el = document.querySelector(config.BODY_SELECTOR);

    if (!el) {
      el = document.querySelector(config.BODY_SELECTOR_FALLBACK);
    }

    if (!el) {
      var result = makeResult(
        t('check_body'),
        'fail',
        tHTML('body_not_found', { selector: config.BODY_SELECTOR }),
        [],
        true
      );
      result._bodyElement = null;
      return result;
    }

    var result = makeResult(
      t('check_body'),
      'pass',
      t('body_pass')
    );
    result._bodyElement = el;
    return result;
  }

  // ============================================================
  //  UTILITY: IS EXEMPT LINK
  // ============================================================
  function isExemptLink(href, linkText, config) {
    var hrefLower = href.toLowerCase();
    var textLower = (linkText || '').toLowerCase().trim();

    var exemptDomains = config.UTM_EXEMPT_DOMAINS || [];
    try {
      var hostname = new URL(href).hostname.replace(/^www\./, '');
      if (exemptDomains.some(function (d) { return hostname === d || hostname.endsWith('.' + d); })) {
        return true;
      }
    } catch (e) { /* broken URL */ }

    var exemptUrlKeywords = config.UTM_EXEMPT_URL_KEYWORDS || [];
    if (exemptUrlKeywords.some(function (kw) { return hrefLower.includes(kw.toLowerCase()); })) {
      return true;
    }

    var exemptTexts = config.UTM_EXEMPT_LINK_TEXTS || [];
    if (exemptTexts.some(function (tx) { return textLower.includes(tx.toLowerCase()); })) {
      return true;
    }

    return false;
  }

  // ============================================================
  //  CHECK 4: UTM CONTENT
  // ============================================================
  function checkUTM(config, bodyElement) {
    var links = bodyElement.querySelectorAll('a[href]');
    var validValues = config.VALID_UTM_CONTENT_VALUES || [];
    var issues = [];
    var badElements = [];
    var checkedCount = 0;
    var exemptCount = 0;

    for (var i = 0; i < links.length; i++) {
      var link = links[i];
      var href = (link.getAttribute('href') || '').trim();
      var linkText = (link.textContent || '').trim();

      if (shouldSkipLink(href, config)) continue;

      if (isExemptLink(href, linkText, config)) {
        exemptCount++;
        continue;
      }

      checkedCount++;

      var url;
      try {
        url = new URL(href);
      } catch (e) {
        continue;
      }

      var utmContent = url.searchParams.get('utm_content');
      var shortHref = href.length > 80 ? href.substring(0, 80) + '…' : href;
      var label = linkText.substring(0, 50) || shortHref;

      if (!utmContent) {
        var errorId = 'qa-err-' + (++_errorIdCounter);
        link.setAttribute(ERROR_ID_ATTR, errorId);
        issues.push({ text: label, missing: t('utm_missing'), _url: href, _errorId: errorId });
        badElements.push(link);
      } else if (!validValues.includes(utmContent)) {
        var errorId = 'qa-err-' + (++_errorIdCounter);
        link.setAttribute(ERROR_ID_ATTR, errorId);
        issues.push({
          text: label,
          missing: t('utm_invalid', { value: utmContent, allowed: validValues.join(', ') }),
          _url: href,
          _errorId: errorId
        });
        badElements.push(link);
      }
    }

    var exemptNote = exemptCount > 0 ? t('utm_exempt_note', { count: exemptCount }) : '';

    var result;
    if (checkedCount === 0) {
      result = makeResult(t('check_utm'), 'warn', t('utm_no_links') + exemptNote);
    } else if (issues.length === 0) {
      result = makeResult(t('check_utm'), 'pass', t('utm_all_pass', { count: checkedCount }) + exemptNote);
    } else {
      result = makeResult(
        t('check_utm'),
        'fail',
        t('utm_failures', { bad: issues.length, total: checkedCount }) + exemptNote,
        issues
      );
    }
    result._elements = badElements;
    return result;
  }

  // ============================================================
  //  CHECK 5: LINK VALIDATION
  // ============================================================
  function checkLinks(config, bodyElement) {
    var allAnchors = bodyElement.querySelectorAll('a');
    var issues = [];
    var badElements = [];

    if (allAnchors.length === 0) {
      var result = makeResult(
        t('check_links'),
        'warn',
        t('links_no_links')
      );
      result._elements = badElements;
      return result;
    }

    for (var i = 0; i < allAnchors.length; i++) {
      var link = allAnchors[i];
      var href = (link.getAttribute('href') || '').trim();
      var linkText = (link.textContent || '').trim().substring(0, 50) || t('links_empty_text');

      if (!href) {
        var errorId = 'qa-err-' + (++_errorIdCounter);
        link.setAttribute(ERROR_ID_ATTR, errorId);
        issues.push({
          text: linkText,
          problem: t('links_missing_href'),
          _errorId: errorId
        });
        badElements.push(link);
      } else if (href === '#') {
        var errorId = 'qa-err-' + (++_errorIdCounter);
        link.setAttribute(ERROR_ID_ATTR, errorId);
        issues.push({
          text: linkText,
          problem: t('links_empty_anchor'),
          _errorId: errorId
        });
        badElements.push(link);
      } else if (href.startsWith('#')) {
        // Fragment anchor: no DOM highlight, no errorId
        issues.push({
          text: linkText,
          problem: t('links_anchor', { href: href })
        });
      }
    }

    var result;
    if (issues.length === 0) {
      result = makeResult(
        t('check_links'),
        'pass',
        t('links_all_pass', { count: allAnchors.length })
      );
    } else {
      result = makeResult(
        t('check_links'),
        'warn',
        t('links_issues', { bad: issues.length, total: allAnchors.length }),
        issues
      );
    }
    result._elements = badElements;
    return result;
  }

  /**
   * Returns true if the given <img> element is a Gmail inline emoji that should
   * be excluded from image QA checks (alt text, link wrapper).
   *
   * Detection covers four signals — any one is sufficient:
   *   1. class "goomoji"          — Gmail's standard emoji class attribute
   *   2. attribute "data-emoji"   — alternative Gmail emoji marker
   *   3. src contains "/mail/e/"  — Gmail internal emoji CDN path
   *   4. src contains "notoemoji" — Google Fonts NotoEmoji CDN (used by newer Gmail)
   */
  function isEmojiImage(img) {
    if (img.classList.contains('goomoji')) return true;
    if (img.hasAttribute('data-emoji'))    return true;
    var src      = img.getAttribute('src') || '';
    var patterns = (window.QA_QA_CONFIG && window.QA_QA_CONFIG.EMOJI_SRC_PATTERNS) || [];
    for (var p = 0; p < patterns.length; p++) {
      if (src.indexOf(patterns[p]) !== -1) return true;
    }
    return false;
  }

  // ============================================================
  //  CHECK 6: IMAGE ALT TEXT
  // ============================================================
  function checkImageAlts(config, bodyElement) {
    var images = bodyElement.querySelectorAll('img');

    if (images.length === 0) {
      return makeResult(
        t('check_alts'),
        'warn',
        t('alts_no_images')
      );
    }

    var issues = [];
    var badElements = [];
    var skippedTracking = 0;
    var checkedCount = 0;

    for (var i = 0; i < images.length; i++) {
      var img = images[i];

      // Skip Gmail inline emoji images (goomoji class, data-emoji attr, or known CDN paths)
      if (isEmojiImage(img)) continue;

      var attrW = parseInt(img.getAttribute('width') || '0', 10);
      var attrH = parseInt(img.getAttribute('height') || '0', 10);
      var natW = img.naturalWidth;
      var natH = img.naturalHeight;

      if (
        (attrW > 0 && attrW <= 1 && attrH > 0 && attrH <= 1) ||
        (natW > 0 && natW <= 1 && natH > 0 && natH <= 1)
      ) {
        skippedTracking++;
        continue;
      }

      checkedCount++;
      var alt = img.getAttribute('alt');
      var fullSrc = img.getAttribute('src') || '';

      if (alt === null) {
        var errorId = 'qa-err-' + (++_errorIdCounter);
        img.setAttribute(ERROR_ID_ATTR, errorId);
        issues.push({
          src: fullSrc,
          problem: t('alts_missing_attr'),
          _url: fullSrc,
          _errorId: errorId
        });
        badElements.push(img);
      } else if (alt.trim() === '') {
        var errorId = 'qa-err-' + (++_errorIdCounter);
        img.setAttribute(ERROR_ID_ATTR, errorId);
        issues.push({
          src: fullSrc,
          problem: t('alts_empty_attr'),
          _url: fullSrc,
          _errorId: errorId
        });
        badElements.push(img);
      }
    }

    var trackingNote = skippedTracking > 0
      ? t('alts_tracking_note', { count: skippedTracking })
      : '';

    var result;
    if (checkedCount === 0) {
      result = makeResult(
        t('check_alts'),
        'warn',
        t('alts_no_check') + trackingNote
      );
    } else if (issues.length === 0) {
      result = makeResult(
        t('check_alts'),
        'pass',
        t('alts_all_pass', { count: checkedCount }) + trackingNote
      );
    } else {
      result = makeResult(
        t('check_alts'),
        'warn',
        t('alts_issues', { bad: issues.length, total: checkedCount }) + trackingNote,
        issues
      );
    }
    result._elements = badElements;
    return result;
  }

  // ============================================================
  //  CHECK 7: IMAGE LINKS
  // ============================================================
  function checkImageLinks(config, bodyElement) {
    var images = bodyElement.querySelectorAll('img');

    if (images.length === 0) {
      var result = makeResult(
        t('check_img_links'),
        'warn',
        t('img_links_no_images')
      );
      result._elements = [];
      return result;
    }

    var issues = [];
    var badElements = [];
    var skippedTracking = 0;
    var checkedCount = 0;

    for (var i = 0; i < images.length; i++) {
      var img = images[i];

      // Skip Gmail inline emoji images (goomoji class, data-emoji attr, or known CDN paths)
      if (isEmojiImage(img)) continue;

      // Skip 1×1 tracking pixels (same filter as checkImageAlts)
      var attrW = parseInt(img.getAttribute('width') || '0', 10);
      var attrH = parseInt(img.getAttribute('height') || '0', 10);
      var natW = img.naturalWidth;
      var natH = img.naturalHeight;

      if (
        (attrW > 0 && attrW <= 1 && attrH > 0 && attrH <= 1) ||
        (natW > 0 && natW <= 1 && natH > 0 && natH <= 1)
      ) {
        skippedTracking++;
        continue;
      }

      checkedCount++;

      var anchor = img.closest('a');
      var href = anchor ? (anchor.getAttribute('href') || '').trim() : '';

      // Valid: anchor exists AND href is non-empty AND not a bare/fragment anchor
      var isLinked = anchor && href && href !== '#' && !href.startsWith('#');

      if (!isLinked) {
        var fullSrc = img.getAttribute('src') || '';
        var errorId = 'qa-err-' + (++_errorIdCounter);
        img.setAttribute(ERROR_ID_ATTR, errorId);
        issues.push({
          src: fullSrc,
          problem: t('img_links_not_linked'),
          _url: fullSrc,
          _errorId: errorId
        });
        badElements.push(img);
      }
    }

    var trackingNote = skippedTracking > 0
      ? t('img_links_tracking_note', { count: skippedTracking })
      : '';

    var result;
    if (checkedCount === 0) {
      result = makeResult(
        t('check_img_links'),
        'warn',
        t('img_links_no_check') + trackingNote
      );
    } else if (issues.length === 0) {
      result = makeResult(
        t('check_img_links'),
        'pass',
        t('img_links_all_pass', { count: checkedCount }) + trackingNote
      );
    } else {
      result = makeResult(
        t('check_img_links'),
        'fail',
        t('img_links_failures', { bad: issues.length, total: checkedCount }) + trackingNote,
        issues
      );
    }
    result._elements = badElements;
    return result;
  }


  // ============================================================
  //  CHECK 3: PERSONALIZATION TAGS & PLACEHOLDERS
  // ============================================================

  /**
   * Returns a short context snippet (~30 chars) centred on a match position.
   * Used by checkTags to show the QA user where in the text the issue was found.
   *
   * @param {string} text        — Full string containing the match
   * @param {number} matchIndex  — Start index of the matched substring
   * @param {number} matchLength — Length of the matched substring
   * @returns {string}           — "…prefix[match]suffix…" style snippet
   */
  function getContext(text, matchIndex, matchLength) {
    var WINDOW = 30;
    var start   = Math.max(0, matchIndex - WINDOW);
    var end     = Math.min(text.length, matchIndex + matchLength + WINDOW);
    var snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
    if (start > 0)            snippet = '\u2026' + snippet;
    if (end < text.length)    snippet = snippet + '\u2026';
    return snippet;
  }

  /**
   * Applies a single regex pattern to a text string.
   * For each match, pushes one sub-item into `items` and (deduplicated) one
   * element into `badElements` for DOM highlighting.
   *
   * @param {RegExp}      pattern    — Source regex (g flag); re-created internally to reset lastIndex
   * @param {string}      text       — String to scan
   * @param {string}      locLabel   — Translated location label (e.g. "שורת הנושא")
   * @param {Array}       items      — Sub-item array for the result object
   * @param {Element|null} domEl     — DOM element to highlight (null = no element)
   * @param {Array}       badEls     — _elements array for highlighting
   * @param {string}      problemKey — i18n key whose value uses {tag} and {context}
   * @param {string}      severity   — 'fail' or 'warn' — stored on item for status tallying
   */
  function applyTagRegex(pattern, text, locLabel, items, domEl, badEls, problemKey, severity) {
    var re    = new RegExp(pattern.source, 'g');
    var match;
    while ((match = re.exec(text)) !== null) {
      var matchedTag = match[0];
      var context    = getContext(text, match.index, matchedTag.length);
      items.push({
        text:      locLabel,
        problem:   t(problemKey, { tag: matchedTag, context: context }),
        _url:      matchedTag,
        _severity: severity
      });
      if (domEl && badEls.indexOf(domEl) === -1) {
        badEls.push(domEl);
      }
    }
  }

  /**
   * Scans the email subject line, body text nodes, and link hrefs for:
   *   - valid-but-unrendered Flashy tags: {{ var }} / {% tag %}   → warn
   *   - broken/asymmetric tags: {name}} or {{name}               → fail
   *   - internal Hebrew placeholders left in the template         → fail
   *
   * Runs regardless of whether bodyElement is null (subject is always scanned).
   * Always emits its own result — never replaced by a skip_no_body stub.
   *
   * @param {Object}      config       — window.QA_QA_CONFIG
   * @param {Element|null} bodyElement — Email body container, or null
   */
  function checkTags(config, bodyElement) {
    var items      = [];
    var badEls     = [];
    var validPat     = config.VALID_TAG_PATTERN;
    var brokenPat    = config.BROKEN_TAG_PATTERN;
    var gluedPat     = config.GLUED_TAG_PATTERN;
    var placeholders = config.INTERNAL_PLACEHOLDERS || [];

    var locSubject = t('tags_loc_subject');
    var locBody    = t('tags_loc_body');
    var locLink    = t('tags_loc_link');

    // ── Phase 1: Subject line (always runs) ─────────────────────────
    var subjectEl  = document.querySelector(config.SUBJECT_SELECTOR);
    if (subjectEl) {
      var subjText = subjectEl.textContent || '';
      applyTagRegex(brokenPat, subjText, locSubject, items, subjectEl, badEls, 'tags_broken',     'fail');
      applyTagRegex(validPat,  subjText, locSubject, items, subjectEl, badEls, 'tags_unrendered', 'warn');
      applyTagRegex(gluedPat,  subjText, locSubject, items, subjectEl, badEls, 'tags_glued',      'fail');
      placeholders.forEach(function (ph) {
        if (subjText.includes(ph)) {
          var idx = subjText.indexOf(ph);
          items.push({
            text:      locSubject,
            problem:   t('tags_placeholder', { tag: ph, context: getContext(subjText, idx, ph.length) }),
            _url:      ph,
            _severity: 'fail'
          });
          if (badEls.indexOf(subjectEl) === -1) badEls.push(subjectEl);
        }
      });
    }

    // ── Phase 2: Body text nodes via TreeWalker (body-gated) ─────────
    if (bodyElement) {
      var walker = document.createTreeWalker(
        bodyElement,
        NodeFilter.SHOW_TEXT,
        {
          acceptNode: function (node) {
            var parentTag = node.parentElement
              ? node.parentElement.tagName.toUpperCase()
              : '';
            if (parentTag === 'STYLE' || parentTag === 'SCRIPT') {
              return NodeFilter.FILTER_REJECT;
            }
            if (!node.nodeValue || !node.nodeValue.trim()) {
              return NodeFilter.FILTER_SKIP;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        }
      );

      var textNode;
      while ((textNode = walker.nextNode()) !== null) {
        var nodeText = textNode.nodeValue;
        var parentEl = textNode.parentElement;
        applyTagRegex(brokenPat, nodeText, locBody, items, parentEl, badEls, 'tags_broken',     'fail');
        applyTagRegex(validPat,  nodeText, locBody, items, parentEl, badEls, 'tags_unrendered', 'warn');
        applyTagRegex(gluedPat,  nodeText, locBody, items, parentEl, badEls, 'tags_glued',      'fail');
        placeholders.forEach(function (ph) {
          if (nodeText.includes(ph)) {
            var idx = nodeText.indexOf(ph);
            items.push({
              text:      locBody,
              problem:   t('tags_placeholder', { tag: ph, context: getContext(nodeText, idx, ph.length) }),
              _url:      ph,
              _severity: 'fail'
            });
            if (parentEl && badEls.indexOf(parentEl) === -1) badEls.push(parentEl);
          }
        });
      }

      // ── Phase 3: Link hrefs (body-gated) ──────────────────────────
      var anchors = bodyElement.querySelectorAll('a[href]');
      for (var i = 0; i < anchors.length; i++) {
        var href = anchors[i].getAttribute('href') || '';
        applyTagRegex(brokenPat, href, locLink, items, anchors[i], badEls, 'tags_broken',     'fail');
        applyTagRegex(validPat,  href, locLink, items, anchors[i], badEls, 'tags_unrendered', 'warn');
        placeholders.forEach(function (ph) {
          if (href.includes(ph)) {
            var idx = href.indexOf(ph);
            items.push({
              text:      locLink,
              problem:   t('tags_placeholder', { tag: ph, context: getContext(href, idx, ph.length) }),
              _url:      ph,
              _severity: 'fail'
            });
            if (badEls.indexOf(anchors[i]) === -1) badEls.push(anchors[i]);
          }
        });
      }
    }

    // ── Phase 4: Compute overall status ───────────────────────────────
    var failCount = 0;
    var warnCount = 0;
    items.forEach(function (item) {
      if (item._severity === 'fail') failCount++;
      else if (item._severity === 'warn') warnCount++;
    });

    var status, detail;
    if (items.length === 0) {
      status = 'pass';
      detail = t('tags_pass');
    } else if (failCount > 0) {
      status = 'fail';
      detail = t('tags_fail', { count: items.length });
    } else {
      status = 'warn';
      detail = t('tags_warn', { count: warnCount });
    }

    if (!bodyElement) {
      detail = detail + ' ' + t('tags_body_skipped');
    }

    var result     = makeResult(t('check_tags'), status, detail, items);
    result._elements = badEls;
    return result;
  }

  // ============================================================
  //  UTILITY: SHOULD SKIP LINK
  // ============================================================
  function shouldSkipLink(href, config) {
    if (!href) return true;
    var lower = href.toLowerCase().trim();
    return config.SKIP_LINK_PATTERNS.some(function (pattern) { return lower.startsWith(pattern); });
  }

})();
