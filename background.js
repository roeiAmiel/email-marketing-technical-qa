/**
 * QA Gmail QA Assistant - Background Service Worker
 * =====================================================
 *
 * This file runs as a Manifest V3 Service Worker.
 * It has NO access to the DOM. Its sole job is to:
 *   1. Detect when the user clicks the extension icon.
 *   2. Send a toggle message to the content script in the active Gmail tab.
 *   3. Handle the fallback case where the content script isn't yet injected.
 *
 * IMPORTANT: All event listeners MUST be registered synchronously at the
 * top level of this file. MV3 service workers are terminated when idle and
 * restarted on events. If listeners are registered inside async callbacks
 * or promises, they may not be active when the event fires.
 */

// ============================================================
//  ICON CLICK HANDLER
//  Fires when the user clicks the extension icon in the toolbar.
//  NOTE: This only fires because manifest.json has NO "default_popup".
//  If a popup were defined, this event would never fire.
// ============================================================
chrome.action.onClicked.addListener(async (tab) => {
  // Guard: Only act on Gmail tabs.
  // The manifest already restricts content scripts to Gmail,
  // but this is an extra safety check for the service worker.
  if (!tab.url || !tab.url.includes('mail.google.com')) {
    console.log('[QA] Clicked on non-Gmail tab, ignoring.');
    return;
  }

  try {
    // Attempt to send toggle message to the already-injected content script.
    await chrome.tabs.sendMessage(tab.id, { action: 'qa-qa-toggle' });
  } catch (error) {
    // This error typically means: "Could not establish connection.
    // Receiving end does not exist." — i.e., the content script is not
    // yet running in this tab (e.g., the tab was open before the extension
    // was installed or last reloaded).
    console.warn('[QA] Content script not found, injecting programmatically...', error.message);

    try {
      // Programmatically inject the content scripts into the existing tab.
      // Order matters: config.js must load before content.js and panel.js.
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['i18n.js', 'config.js', 'content.js', 'panel.js']
      });

      // After injection, send the toggle message again.
      // Small delay to allow the scripts to initialize their message listeners.
      await new Promise(resolve => setTimeout(resolve, 100));
      await chrome.tabs.sendMessage(tab.id, { action: 'qa-qa-toggle' });

    } catch (injectError) {
      // Injection failed — possibly due to tab permissions or chrome:// URL.
      console.error('[QA] Failed to inject content scripts:', injectError.message);
    }
  }
});
