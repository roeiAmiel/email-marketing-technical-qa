/**
 * QA Gmail QA Assistant - Internationalization (i18n)
 * ======================================================
 *
 * Centralized dictionary and translation engine for Hebrew, English, and Ukrainian.
 * Loaded FIRST in the content script chain so t() is available to all subsequent scripts.
 *
 * Load order: i18n.js -> config.js -> content.js -> panel.js
 *
 * Exposes: window.QAI18n
 *   .t(key, params)    — plain-text lookup with {placeholder} interpolation
 *   .tHTML(key, params) — same, but wraps param values in <bdi> with HTML-escaping
 *   .getLang()          — returns current language code ('he'|'en'|'uk')
 *   .isRTL()            — true when current language is RTL (Hebrew)
 *   .setLang(lang)      — sets language + persists to chrome.storage.local
 *   .loadLang()         — async, reads saved language from chrome.storage.local
 *   .LANGUAGES          — array of { code, label, dir } for the language picker
 */

(function () {
  'use strict';

  // ============================================================
  //  DICTIONARIES
  // ============================================================

  const _dictionaries = {

    // ────────────────────────────────────────────────────────────
    //  HEBREW (default / fallback)
    // ────────────────────────────────────────────────────────────
    he: {
      // Check names
      check_subject: 'שורת נושא',
      check_body: 'גוף המייל',
      check_utm: 'פרמטר utm_content',
      check_links: 'תקינות קישורים',
      check_alts: 'טקסט חלופי לתמונות',
      check_signature: 'חתימה',
      check_utm_skipped: 'פרמטרי UTM',

      // Subject check
      subject_not_found: 'לא נמצאה שורת נושא. האם מייל פתוח? (selector: {selector})',
      subject_empty: 'שורת הנושא ריקה',
      subject_missing_word: 'חסרה המילה "{word}" בנושא. נמצא: "{found}"',
      subject_pass: 'נמצאה "{word}" ✓ | נושא: "{found}"',

      // Body check
      body_not_found: 'לא נמצא גוף מייל. האם מייל פתוח? (selector: {selector})',
      body_pass: 'גוף המייל נמצא ✓ | כל הבדיקות הבאות מבוצעות בתוכו',

      // Skip message
      skip_no_body: 'לא ניתן לבדוק — גוף המייל לא נמצא',

      // UTM check
      utm_missing: 'חסר utm_content',
      utm_invalid: 'ערך לא חוקי: "{value}" | מותר: {allowed}',
      utm_exempt_note: ' | {count} קישורים פטורים (רשתות חברתיות/הסרה/תקנון)',
      utm_no_links: 'לא נמצאו קישורים לבדיקה',
      utm_all_pass: 'כל {count} הקישורים מכילים utm_content חוקי ✓',
      utm_failures: '{bad} מתוך {total} קישורים עם utm_content חסר או לא חוקי',

      // Link check
      links_no_links: 'לא נמצאו קישורים בגוף המייל',
      links_empty_text: '[ריק]',
      links_missing_href: 'חסר href לחלוטין',
      links_empty_anchor: 'קישור עוגן ריק (#)',
      links_anchor: 'קישור עוגן: {href}',
      links_all_pass: 'כל {count} הקישורים תקינים מבחינה מבנית ✓',
      links_issues: '{bad} מתוך {total} קישורים בעייתיים',

      // Image alt check
      alts_no_images: 'לא נמצאו תמונות בגוף המייל',
      alts_no_check: 'לא נמצאו תמונות לבדיקה',
      alts_missing_attr: 'חסרה תכונת alt לחלוטין',
      alts_empty_attr: 'תכונת alt קיימת אך ריקה',
      alts_tracking_note: ' (דולגו {count} פיקסלי מעקב)',
      alts_all_pass: 'כל {count} התמונות מכילות alt תקין ✓',
      alts_issues: '{bad} מתוך {total} תמונות חסרות alt',

      // Image link check
      check_img_links: 'קישורים לתמונות',
      img_links_no_images: 'לא נמצאו תמונות בגוף המייל',
      img_links_no_check: 'לא נמצאו תמונות לבדיקה',
      img_links_not_linked: 'התמונה אינה עטופה בקישור',
      img_links_all_pass: 'כל {count} התמונות עטופות בקישור תקין ✓',
      img_links_failures: '{bad} מתוך {total} תמונות אינן עטופות בקישור',
      img_links_tracking_note: ' (דולגו {count} פיקסלי מעקב)',

      // Signature check
      sig_pass_link: 'נמצאה חתימת qa ✓ (קישור ל-{domain})',
      sig_pass_text: 'נמצאה חתימת qa ✓ (טקסט בגוף המייל)',
      sig_fail: 'חתימת qa לא נמצאה (לא נמצא קישור ל-{domain} ולא הופיע הטקסט "qa")',

      // Tags check
      check_tags: 'תגיות פרסונליזציה',
      tags_pass: 'לא נמצאו תגיות או פלייסהולדרים שלא הוחלפו ✓',
      tags_warn: '{count} תגיות Flashy שלא הוחלפו — יש לוודא שאינן שגויות',
      tags_fail: 'נמצאו {count} בעיות תגיות פרסונליזציה',
      tags_body_skipped: '(גוף המייל לא נמצא — נסרקה שורת הנושא בלבד)',
      tags_unrendered: 'תגית שלא הוחלפה: "{tag}" | הקשר: {context}',
      tags_broken: 'תגית שבורה (סוגריים לא סימטריים): "{tag}" | הקשר: {context}',
      tags_placeholder: 'פלייסהולדר פנימי שלא הוחלף: "{tag}" | הקשר: {context}',
      tags_glued: 'תגית חסומה (צמודה למילה ללא רווח): "{tag}" | הקשר: {context}',
      tags_loc_subject: 'שורת הנושא',
      tags_loc_body: 'גוף המייל',
      tags_loc_link: 'קישור',

      // Panel UI
      panel_subtitle: 'בדיקת איכות — Gmail',
      close_title: 'סגור',
      close_aria: 'סגור פאנל',
      summary_pass: '{count} עברו',
      summary_warn: '{count} אזהרות',
      summary_fail: '{count} נכשלו',
      tab_overview: 'דוח מלא',
      tab_checklist: 'צ\'קליסט לתיקון',
      more_items: '... ועוד {count} פריטים נוספים',
      disclaimer: 'שים לב: התוסף אינו בודק את הגדרות הקהל/פילטרים. יש לוודא זאת ידנית בפלאשי.',

      // Sub-item templates
      sub_missing: '"{label}" — חסר: {missing}',
      sub_problem: '"{label}" — {problem}',

      // Checklist
      area_manual: 'בדיקות מערכת (ידני)',
      area_auto: 'שגיאות טכניות (אוטומטי)',
      checklist_empty: 'הכל תקין! אין שגיאות לתיקון 🎉',
      checklist_cheer: 'יש לך את זה 💪 אנחנו סומכים עלייך ✨',

      // Manual checks
      manual_campaign_name: 'שם קמפיין תקין (Campaign Name)',
      manual_campaign_name_hint: 'פורמט: מטרה | נושא | סגמנט | תת-סגמנט | זמן שליחה | שלב בקונספט',
      manual_utm_campaign: 'פרמטר קמפיין בקישורים (utm_campaign)',
      manual_utm_campaign_hint: 'פורמט: [נושא]_[חודש][שנה]  •  לדוגמה: birthday_feb26',
      manual_preheader: 'טקסט מקדים (Preheader)',
      manual_preheader_hint: 'אינו ריק ומשלים בצורה הגיונית את שורת הנושא',
      manual_sender: 'פרופיל שליחה (Sender Profile)',
      manual_sender_hint: 'From Name ו-From Email מוגדרים נכון ורלוונטיים למותג',
      manual_coupon: 'תקינות קופון (אם קיים)',
      manual_coupon_hint: 'לבצע טסט בעגלת הקניות — לוודא שהקופון עובד ושההנחה תואמת למה שכתוב במייל',
      manual_links_qa: 'רלוונטיות קישורים (QA תוכן)',
      manual_links_qa_hint: 'ללחוץ על כל הכפתורים והתמונות ולוודא שמובילים לעמוד הנכון באתר',
      manual_mobile: 'תקינות תצוגה במובייל (Mobile QA)',
      manual_mobile_hint: 'לבדוק נראות במסך קטן — אין שבירות שורה, אין עיוותים בטקסט החי או בכפתורים',

      // Language picker
      lang_label: 'שפה',

      // Refresh / Toast
      refresh_label: 'רענן בדיקה',
      toast_message: 'נראה שעברת למייל אחר.',
      toast_cta: 'רענן עכשיו',

      // Copy button
      copy_url: 'העתק כתובת',

      // Focus button
      focus_btn:      'הצג במייל',
      element_hidden: 'האלמנט מוסתר בתוך קוד המייל',

      // Dark mode tester
      dark_toggle_title_off: 'הפעל תצוגת Dark Mode',
      dark_toggle_title_on:  'כבה תצוגת Dark Mode',
      manual_dark_mode:      'בדיקת ניגודיות / Dark Mode',
      manual_dark_mode_hint: 'הפעל Dark Mode בפאנל ובדוק שתמונות ולוגואים נראים תקין על רקע כהה'
    },

    // ────────────────────────────────────────────────────────────
    //  ENGLISH
    // ────────────────────────────────────────────────────────────
    en: {
      // Check names
      check_subject: 'Subject Line',
      check_body: 'Email Body',
      check_utm: 'utm_content Parameter',
      check_links: 'Link Validation',
      check_alts: 'Image Alt Text',
      check_signature: 'Signature',
      check_utm_skipped: 'UTM Parameters',

      // Subject check
      subject_not_found: 'Subject line not found. Is an email open? (selector: {selector})',
      subject_empty: 'Subject line is empty',
      subject_missing_word: 'Missing "{word}" in subject. Found: "{found}"',
      subject_pass: 'Found "{word}" ✓ | Subject: "{found}"',

      // Body check
      body_not_found: 'Email body not found. Is an email open? (selector: {selector})',
      body_pass: 'Email body found ✓ | All following checks run inside it',

      // Skip message
      skip_no_body: 'Cannot check — email body not found',

      // UTM check
      utm_missing: 'Missing utm_content',
      utm_invalid: 'Invalid value: "{value}" | Allowed: {allowed}',
      utm_exempt_note: ' | {count} exempt links (social/unsubscribe/legal)',
      utm_no_links: 'No links found to check',
      utm_all_pass: 'All {count} links contain valid utm_content ✓',
      utm_failures: '{bad} of {total} links with missing or invalid utm_content',

      // Link check
      links_no_links: 'No links found in email body',
      links_empty_text: '[empty]',
      links_missing_href: 'Missing href entirely',
      links_empty_anchor: 'Empty anchor link (#)',
      links_anchor: 'Anchor link: {href}',
      links_all_pass: 'All {count} links are structurally valid ✓',
      links_issues: '{bad} of {total} links are problematic',

      // Image alt check
      alts_no_images: 'No images found in email body',
      alts_no_check: 'No images to check',
      alts_missing_attr: 'Missing alt attribute entirely',
      alts_empty_attr: 'Alt attribute present but empty',
      alts_tracking_note: ' (skipped {count} tracking pixels)',
      alts_all_pass: 'All {count} images have valid alt text ✓',
      alts_issues: '{bad} of {total} images missing alt',

      // Image link check
      check_img_links: 'Image Links',
      img_links_no_images: 'No images found in email body',
      img_links_no_check: 'No images to check',
      img_links_not_linked: 'Image is not wrapped in a link',
      img_links_all_pass: 'All {count} images are wrapped in valid links ✓',
      img_links_failures: '{bad} of {total} images are not wrapped in a link',
      img_links_tracking_note: ' (skipped {count} tracking pixels)',

      // Signature check
      sig_pass_link: 'QA signature found ✓ (link to {domain})',
      sig_pass_text: 'QA signature found ✓ (text in email body)',
      sig_fail: 'QA signature not found (no link to {domain} and no "qa" text)',

      // Tags check
      check_tags: 'Personalization Tags',
      tags_pass: 'No unreplaced tags or placeholders found ✓',
      tags_warn: '{count} Flashy tag(s) not replaced — verify they are not errors',
      tags_fail: '{count} personalization tag issue(s) found',
      tags_body_skipped: '(Email body not found — subject line only was scanned)',
      tags_unrendered: 'Tag not replaced: "{tag}" | Context: {context}',
      tags_broken: 'Broken tag (asymmetric braces): "{tag}" | Context: {context}',
      tags_placeholder: 'Unreplaced internal placeholder: "{tag}" | Context: {context}',
      tags_glued: 'Blocked tag (glued to word without space): "{tag}" | Context: {context}',
      tags_loc_subject: 'Subject line',
      tags_loc_body: 'Email body',
      tags_loc_link: 'Link',

      // Panel UI
      panel_subtitle: 'Quality Check — Gmail',
      close_title: 'Close',
      close_aria: 'Close panel',
      summary_pass: '{count} passed',
      summary_warn: '{count} warnings',
      summary_fail: '{count} failed',
      tab_overview: 'Full Report',
      tab_checklist: 'Fix Checklist',
      more_items: '... and {count} more items',
      disclaimer: 'Note: The extension does not check audience/filter settings. Verify manually in Flashy.',

      // Sub-item templates
      sub_missing: '"{label}" — missing: {missing}',
      sub_problem: '"{label}" — {problem}',

      // Checklist
      area_manual: 'System Checks (Manual)',
      area_auto: 'Technical Errors (Auto)',
      checklist_empty: 'All clear! No errors to fix 🎉',
      checklist_cheer: 'You got this 💪 We believe in you ✨',

      // Manual checks
      manual_campaign_name: 'Valid Campaign Name',
      manual_campaign_name_hint: 'Format: Goal | Subject | Segment | Sub-segment | Send time | Concept stage',
      manual_utm_campaign: 'Campaign parameter in links (utm_campaign)',
      manual_utm_campaign_hint: 'Format: [subject]_[month][year]  •  e.g. birthday_feb26',
      manual_preheader: 'Preheader Text',
      manual_preheader_hint: 'Not empty and logically complements the subject line',
      manual_sender: 'Sender Profile',
      manual_sender_hint: 'From Name and From Email are set correctly and relevant to the brand',
      manual_coupon: 'Coupon Validity (if applicable)',
      manual_coupon_hint: 'Test in cart — verify coupon works and discount matches what the email says',
      manual_links_qa: 'Link Relevance (Content QA)',
      manual_links_qa_hint: 'Click all buttons and images to verify they lead to the correct page',
      manual_mobile: 'Mobile Display (Mobile QA)',
      manual_mobile_hint: 'Check on small screen — no line breaks, no distortion in live text or buttons',

      // Language picker
      lang_label: 'Language',

      // Refresh / Toast
      refresh_label: 'Refresh scan',
      toast_message: 'Looks like you switched to a different email.',
      toast_cta: 'Refresh now',

      // Copy button
      copy_url: 'Copy URL',

      // Focus button
      focus_btn:      'Show in email',
      element_hidden: 'Element is hidden within the email code',

      // Dark mode tester
      dark_toggle_title_off: 'Enable Dark Mode',
      dark_toggle_title_on:  'Disable Dark Mode',
      manual_dark_mode:      'Dark Mode Contrast Check',
      manual_dark_mode_hint: 'Enable Dark Mode in the panel and verify logos and images are visible on a dark background'
    },

    // ────────────────────────────────────────────────────────────
    //  UKRAINIAN
    // ────────────────────────────────────────────────────────────
    uk: {
      // Check names
      check_subject: 'Тема листа',
      check_body: 'Тіло листа',
      check_utm: 'Параметр utm_content',
      check_links: 'Перевірка посилань',
      check_alts: 'Alt-текст зображень',
      check_signature: 'Підпис',
      check_utm_skipped: 'Параметри UTM',

      // Subject check
      subject_not_found: 'Тему листа не знайдено. Чи відкритий лист? (selector: {selector})',
      subject_empty: 'Тема листа порожня',
      subject_missing_word: 'Відсутнє слово "{word}" у темі. Знайдено: "{found}"',
      subject_pass: 'Знайдено "{word}" ✓ | Тема: "{found}"',

      // Body check
      body_not_found: 'Тіло листа не знайдено. Чи відкритий лист? (selector: {selector})',
      body_pass: 'Тіло листа знайдено ✓ | Усі наступні перевірки виконуються в ньому',

      // Skip message
      skip_no_body: 'Неможливо перевірити — тіло листа не знайдено',

      // UTM check
      utm_missing: 'Відсутній utm_content',
      utm_invalid: 'Недійсне значення: "{value}" | Дозволені: {allowed}',
      utm_exempt_note: ' | {count} звільнених посилань (соцмережі/відписка/юридичні)',
      utm_no_links: 'Посилань для перевірки не знайдено',
      utm_all_pass: 'Усі {count} посилань містять дійсний utm_content ✓',
      utm_failures: '{bad} з {total} посилань з відсутнім або недійсним utm_content',

      // Link check
      links_no_links: 'Посилань у тілі листа не знайдено',
      links_empty_text: '[порожньо]',
      links_missing_href: 'Повністю відсутній href',
      links_empty_anchor: 'Порожнє якірне посилання (#)',
      links_anchor: 'Якірне посилання: {href}',
      links_all_pass: 'Усі {count} посилань структурно коректні ✓',
      links_issues: '{bad} з {total} посилань проблемні',

      // Image alt check
      alts_no_images: 'Зображень у тілі листа не знайдено',
      alts_no_check: 'Немає зображень для перевірки',
      alts_missing_attr: 'Повністю відсутній атрибут alt',
      alts_empty_attr: 'Атрибут alt присутній, але порожній',
      alts_tracking_note: ' (пропущено {count} пікселів відстеження)',
      alts_all_pass: 'Усі {count} зображень мають коректний alt ✓',
      alts_issues: '{bad} з {total} зображень без alt',

      // Image link check
      check_img_links: 'Посилання на зображення',
      img_links_no_images: 'Зображень у тілі листа не знайдено',
      img_links_no_check: 'Немає зображень для перевірки',
      img_links_not_linked: 'Зображення не обгорнуте у посилання',
      img_links_all_pass: 'Усі {count} зображень обгорнуті у коректне посилання ✓',
      img_links_failures: '{bad} з {total} зображень не обгорнуті у посилання',
      img_links_tracking_note: ' (пропущено {count} пікселів відстеження)',

      // Signature check
      sig_pass_link: 'Підпис qa знайдено ✓ (посилання на {domain})',
      sig_pass_text: 'Підпис qa знайдено ✓ (текст у тілі листа)',
      sig_fail: 'Підпис qa не знайдено (немає посилання на {domain} і тексту "qa")',

      // Tags check
      check_tags: 'Теги персоналізації',
      tags_pass: 'Незамінених тегів або плейсхолдерів не знайдено ✓',
      tags_warn: '{count} тег(ів) Flashy не замінено — перевірте, чи це не помилка',
      tags_fail: 'Знайдено {count} проблем(у) з тегами персоналізації',
      tags_body_skipped: '(Тіло листа не знайдено — просканована лише тема)',
      tags_unrendered: 'Тег не замінено: "{tag}" | Контекст: {context}',
      tags_broken: 'Зламаний тег (несиметричні дужки): "{tag}" | Контекст: {context}',
      tags_placeholder: 'Незамінений внутрішній плейсхолдер: "{tag}" | Контекст: {context}',
      tags_glued: 'Заблокований тег (приклеєний до слова без пробілу): "{tag}" | Контекст: {context}',
      tags_loc_subject: 'Тема листа',
      tags_loc_body: 'Тіло листа',
      tags_loc_link: 'Посилання',

      // Panel UI
      panel_subtitle: 'Перевірка якості — Gmail',
      close_title: 'Закрити',
      close_aria: 'Закрити панель',
      summary_pass: '{count} пройшли',
      summary_warn: '{count} попереджень',
      summary_fail: '{count} помилок',
      tab_overview: 'Повний звіт',
      tab_checklist: 'Чекліст виправлень',
      more_items: '... та ще {count} елементів',
      disclaimer: 'Увага: розширення не перевіряє налаштування аудиторії/фільтрів. Перевірте вручну у Flashy.',

      // Sub-item templates
      sub_missing: '"{label}" — відсутнє: {missing}',
      sub_problem: '"{label}" — {problem}',

      // Checklist
      area_manual: 'Системні перевірки (ручні)',
      area_auto: 'Технічні помилки (авто)',
      checklist_empty: 'Все гаразд! Помилок не знайдено 🎉',
      checklist_cheer: 'У тебе все вийде 💪 Ми в тебе віримо ✨',

      // Manual checks
      manual_campaign_name: 'Коректна назва кампанії',
      manual_campaign_name_hint: 'Формат: Мета | Тема | Сегмент | Підсегмент | Час відправки | Етап концепції',
      manual_utm_campaign: 'Параметр кампанії в посиланнях (utm_campaign)',
      manual_utm_campaign_hint: 'Формат: [тема]_[місяць][рік]  •  наприклад: birthday_feb26',
      manual_preheader: 'Текст прегедера (Preheader)',
      manual_preheader_hint: 'Не порожній і логічно доповнює тему листа',
      manual_sender: 'Профіль відправника (Sender Profile)',
      manual_sender_hint: 'From Name та From Email налаштовані правильно та відповідають бренду',
      manual_coupon: 'Дійсність купона (якщо є)',
      manual_coupon_hint: 'Перевірити в кошику — переконатися, що купон працює і знижка відповідає тексту листа',
      manual_links_qa: 'Релевантність посилань (QA контенту)',
      manual_links_qa_hint: 'Натиснути всі кнопки та зображення і переконатися, що вони ведуть на правильну сторінку',
      manual_mobile: 'Мобільне відображення (Mobile QA)',
      manual_mobile_hint: 'Перевірити на малому екрані — без переносів рядків, без спотворень у тексті чи кнопках',

      // Language picker
      lang_label: 'Мова',

      // Refresh / Toast
      refresh_label: 'Оновити перевірку',
      toast_message: 'Схоже, ви перейшли до іншого листа.',
      toast_cta: 'Оновити зараз',

      // Copy button
      copy_url: 'Копіювати URL',

      // Focus button
      focus_btn:      'Показати у листі',
      element_hidden: 'Елемент прихований у коді листа',

      // Dark mode tester
      dark_toggle_title_off: 'Увімкнути темний режим',
      dark_toggle_title_on:  'Вимкнути темний режим',
      manual_dark_mode:      'Перевірка контрасту / Dark Mode',
      manual_dark_mode_hint: 'Увімкніть темний режим і перевірте логотипи та зображення на темному фоні'
    }
  };

  // ============================================================
  //  TRANSLATION ENGINE
  // ============================================================

  let _currentLang = 'he';

  /**
   * Escapes HTML special characters to prevent XSS when using tHTML().
   */
  function escapeHTML(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  window.QAI18n = {

    /** Available languages for the picker UI. */
    LANGUAGES: [
      { code: 'he', label: 'עברית', dir: 'rtl' },
      { code: 'en', label: 'English', dir: 'ltr' },
      { code: 'uk', label: 'Українська', dir: 'ltr' }
    ],

    /**
     * Translates a key to the current language with optional {placeholder} interpolation.
     * Falls back to Hebrew if key is missing in current language.
     *
     * @param {string} key    - Dictionary key (e.g. 'check_subject')
     * @param {Object} [params] - Placeholder values (e.g. { count: 5 })
     * @returns {string} Plain text
     */
    t: function (key, params) {
      var str = (_dictionaries[_currentLang] && _dictionaries[_currentLang][key])
                || _dictionaries.he[key]
                || key;
      if (params) {
        Object.keys(params).forEach(function (k) {
          str = str.split('{' + k + '}').join(String(params[k]));
        });
      }
      return str;
    },

    /**
     * Like t(), but wraps each interpolated param value in <bdi> for
     * bidirectional isolation, and HTML-escapes the values.
     * Use this when the result will be set via innerHTML.
     *
     * @param {string} key
     * @param {Object} [params]
     * @returns {string} HTML string (safe — params are escaped)
     */
    tHTML: function (key, params) {
      var str = (_dictionaries[_currentLang] && _dictionaries[_currentLang][key])
                || _dictionaries.he[key]
                || key;
      if (params) {
        Object.keys(params).forEach(function (k) {
          var escaped = escapeHTML(String(params[k]));
          str = str.split('{' + k + '}').join('<bdi>' + escaped + '</bdi>');
        });
      }
      return str;
    },

    /** Returns current language code ('he', 'en', or 'uk'). */
    getLang: function () {
      return _currentLang;
    },

    /** Returns true if the current language is RTL. */
    isRTL: function () {
      return _currentLang === 'he';
    },

    /**
     * Sets the active language and persists to chrome.storage.local.
     * @param {string} lang - 'he', 'en', or 'uk'
     */
    setLang: function (lang) {
      if (_dictionaries[lang]) {
        _currentLang = lang;
        try {
          chrome.storage.local.set({ qa_qa_lang: lang });
        } catch (e) {
          // storage may be unavailable in some edge cases
        }
      }
    },

    /**
     * Loads the saved language preference from chrome.storage.local.
     * Must be awaited before first panel render.
     */
    loadLang: async function () {
      try {
        var data = await chrome.storage.local.get('qa_qa_lang');
        if (data.qa_qa_lang && _dictionaries[data.qa_qa_lang]) {
          _currentLang = data.qa_qa_lang;
        }
      } catch (e) {
        // Default remains 'he'
      }
    }
  };

})();
