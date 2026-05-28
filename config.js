/**
 * QA Gmail QA Assistant - Configuration File
 * ==============================================
 *
 * IMPORTANT FOR MAINTAINERS:
 * Gmail uses obfuscated, auto-generated CSS class names (e.g., "hP", "gD", "a3s")
 * that are NOT documented by Google and CAN CHANGE without notice after any Gmail
 * front-end deployment.
 *
 * If the extension stops working after a Gmail update, THIS FILE is your first stop.
 *
 * HOW TO DEBUG BROKEN SELECTORS:
 * 1. Open Gmail in Chrome and navigate to an open email.
 * 2. Right-click the element you're looking for (subject, sender, body).
 * 3. Click "Inspect" to open DevTools.
 * 4. Look at the class names on the element and update the selector below.
 * 5. You can also run: document.querySelector('h2.hP') in the DevTools console
 *    to test selectors live before updating this file.
 *
 * No other file needs to be changed when Gmail updates its DOM structure.
 */

window.QA_QA_CONFIG = {

  // ============================================================
  //  GMAIL DOM SELECTORS
  //  Update these when Gmail changes its class names
  // ============================================================

  /**
   * Subject Line Selector
   * ---------------------
   * The email subject heading shown at the top of an open conversation.
   * Gmail renders it as: <h2 class="hP">Subject text here</h2>
   *
   * If broken: Look for the large heading text at the top of the email thread.
   * It should be an <h2> tag. Check its class attribute.
   */
  SUBJECT_SELECTOR: 'h2.hP',

  /**
   * Email Body Container Selector
   * ------------------------------
   * The div that wraps the actual rendered HTML content of the email.
   * ALL checks for links, images, and signature are scoped to this container.
   * Gmail renders it as: <div class="a3s aiL">...email HTML content...</div>
   *
   * Note: Gmail may also use "a3s aXjCH" or similar variants.
   * The key class is "a3s" — it identifies the message body container.
   *
   * If broken: Right-click on the email body text and inspect. Look for a
   * containing <div> with class "a3s". It wraps the entire email HTML payload.
   *
   * CRITICAL: Never run checks on document-level — always scope to this element
   * to avoid false positives from Gmail's own UI links and images.
   */
  BODY_SELECTOR: 'div.a3s.aiL',

  /**
   * Fallback Body Selector
   * -----------------------
   * Used if the primary BODY_SELECTOR fails to find the container.
   * This targets any div with the "a3s" class (the secondary class may vary).
   */
  BODY_SELECTOR_FALLBACK: 'div.a3s',

  // ============================================================
  //  QA CHECK CONFIGURATION
  //  Business logic constants — update as requirements change
  // ============================================================

  /**
   * Required text in subject line.
   * Israeli consumer protection law (amendment 40) requires commercial emails
   * to include the word "פרסומת" (Advertisement) in the subject.
   */
  REQUIRED_SUBJECT_TEXT: 'פרסומת',

  /**
   * ערכים חוקיים לפרמטר utm_content.
   * כל לינק חיצוני במייל חייב לכלול ?utm_content= עם אחד מהערכים הבאים.
   * לינק ללא utm_content, או עם ערך שאינו ברשימה — נחשב שגיאה.
   * להוספת ערך חדש: הוסף מחרוזת למערך ושמור.
   */
  VALID_UTM_CONTENT_VALUES: [
    'logo',
    'hero',
    'strip',
    'product1',
    'product2',
    'product3',
    'product4',
    'product5',
    'product6',
    'bottom',
    'bottom_image',
    'footer',
    'body',
    'cta',
    'gif',
    'timer',
    'title'
  ],

  /**
   * לינקים פטורים מבדיקת utm_content — לפי דומיין
   * ------------------------------------------------
   * אם הדומיין של הלינק מופיע ברשימה הזו — הלינק פטור.
   * כולל רשתות חברתיות ואפליקציות מסרים.
   */
  UTM_EXEMPT_DOMAINS: [
    'instagram.com',
    'facebook.com',
    'fb.com',
    'youtube.com',
    'youtu.be',
    'wa.me',
    'whatsapp.com',
    'twitter.com',
    'x.com',
    'tiktok.com',
    'linkedin.com',
    'qa.co.il'
  ],

  /**
   * לינקים פטורים מבדיקת utm_content — לפי מילות מפתח ב-URL
   * ----------------------------------------------------------
   * אם ה-URL (href) מכיל אחת מהמחרוזות הבאות — הלינק פטור.
   * מכסה קישורי הסרה, תקנון, משלוחים, צור קשר וכד'.
   */
  UTM_EXEMPT_URL_KEYWORDS: [
    'unsubscribe',
    'optout',
    'opt-out',
    'terms',
    'privacy',
    'shipping',
    'delivery',
    'contact',
    'תקנון',
    'הסרה',
    'משלוח'
  ],

  /**
   * לינקים פטורים מבדיקת utm_content — לפי טקסט הלינק (anchor text)
   * ------------------------------------------------------------------
   * אם הטקסט הגלוי של הלינק מכיל אחת מהמחרוזות הבאות — הלינק פטור.
   * בדיקה case-insensitive.
   */
  UTM_EXEMPT_LINK_TEXTS: [
    'הסרה',
    'להסרה',
    'הסר אותי',
    'לביטול הרשמה',
    'תקנון',
    'תקנון האתר',
    'מדיניות פרטיות',
    'משלוחים',
    'מדיניות משלוחים',
    'צור קשר',
    'צרו קשר',
    'contact',
    'unsubscribe'
  ],

  /**
   * Required signature text.
   * The exact string (case-sensitive) that must appear in the email body.
   * Used to verify the email was created using the QA platform.
   */
  REQUIRED_SIGNATURE: 'Created by qa',

  /**
   * Link prefixes to skip during UTM and link validation checks.
   * These link types are not external URLs and should not be checked for UTM params.
   *  - 'mailto:' → email address links
   *  - 'javascript:' → inline scripts (should not appear in campaign emails anyway)
   *  - '#' → anchor links pointing to same-page sections
   *  - 'tel:' → phone number links
   */
  SKIP_LINK_PATTERNS: ['mailto:', 'javascript:', '#', 'tel:'],

  /**
   * URL substrings that identify Gmail-rendered emoji images.
   * Gmail converts emoji characters in email body text to inline <img> elements
   * served from its internal CDN (path: /mail/e/). These images are decorative
   * inline characters — they need no <a> wrapper and no alt text.
   * Checked via String.prototype.indexOf() against img.getAttribute('src').
   */
  EMOJI_SRC_PATTERNS: ['/mail/e/', 'notoemoji'],

  // ============================================================
  //  PERSONALIZATION TAG DETECTION
  // ============================================================

  /**
   * Matches valid (but unrendered) Flashy/Jinja template tags in text.
   * These appear when a test email is sent and the tag engine did not
   * substitute the value — a warning to manually verify the tag name.
   *
   * Matches: {{ variable }}, {{ var | filter }}, {% if ... %}, {% endif %}, etc.
   * NOTE: Must be re-created with `new RegExp(source, 'g')` per string to reset lastIndex.
   */
  VALID_TAG_PATTERN: /\{\{[^{}]+\}\}|\{%[^{}]+%\}/g,

  /**
   * Matches broken/asymmetric Flashy template tags — a typo where one brace
   * is missing. Latin-character tag names only ([a-zA-Z_][\w.]*).
   * Hebrew content like {שם} is handled by INTERNAL_PLACEHOLDERS (exact-match list).
   *
   * Alternative 1: {name}}  — single open brace, double close
   * Alternative 2: {{name}  — double open brace, single close
   *
   * Lookbehind/lookahead prevent matching valid {{name}} in either alternative.
   * NOTE: Must be re-created with `new RegExp(source, 'g')` per string to reset lastIndex.
   */
  BROKEN_TAG_PATTERN: /(?<!\{)\{([a-zA-Z_][\w.]*)\}\}|\{\{([a-zA-Z_][\w.]*)\}(?!\})/g,

  /**
   * Matches a valid Flashy tag ({{ }} or {% %}) that is directly adjacent
   * to a Hebrew letter (\u05d0-\u05ea), Latin letter, or digit — with no
   * space separator. Flashy requires whitespace around tags; a glued tag
   * fails to render and is displayed to the customer as raw code.
   *
   * Punctuation adjacent to a tag (. , ! ? : -) does NOT trigger this pattern.
   * Applies to visible text only — never to link hrefs.
   *
   * Four alternatives cover: tag preceded by letter/digit, tag followed by
   * letter/digit, for both {{ }} and {% %} syntax.
   * NOTE: Must be re-created with `new RegExp(source, 'g')` per string to reset lastIndex.
   */
  GLUED_TAG_PATTERN: /(?<=[a-zA-Z\u05d0-\u05ea0-9])\{\{[^{}]+\}\}|\{\{[^{}]+\}\}(?=[a-zA-Z\u05d0-\u05ea0-9])|(?<=[a-zA-Z\u05d0-\u05ea0-9])\{%[^{}]+%\}|\{%[^{}]+%\}(?=[a-zA-Z\u05d0-\u05ea0-9])/g,

  /**
   * Internal/unfilled Hebrew placeholders used during template authoring.
   * These must never appear in an email sent to real customers.
   * Matched by exact string via String.prototype.includes() — not regex —
   * to avoid false positives with regular Hebrew text in parentheses.
   */
  INTERNAL_PLACEHOLDERS: [
    '(שם)',
    '{שם}',
    '(שם פרטי)',
    '{שם פרטי}',
    '(תאריך דינמי)',
    '{תוקף דינמי}',
    '{דינמי}',
    '(דינמי)',
    '{נקודות}',
    '(נקודות)'
  ],

  // ============================================================
  //  UI CONFIGURATION
  // ============================================================

  /**
   * Unique DOM ID for the Shadow DOM host element.
   * Used to prevent duplicate panel injection and to toggle visibility.
   * Must be unique enough to not clash with any Gmail element IDs.
   */
  PANEL_HOST_ID: 'qa-qa-assistant-panel-host',

  /**
   * Z-index for the floating panel.
   * Must be higher than Gmail's modal overlays and compose windows.
   * 2147483647 is the maximum possible z-index value in CSS.
   */
  PANEL_Z_INDEX: 2147483647,

  /**
   * ID for the <style> tag injected into document.head when dark mode is active.
   * Used to find and remove the tag when dark mode is toggled off or reset.
   */
  DARK_MODE_STYLE_ID: 'qa-dark-mode-style'
};
