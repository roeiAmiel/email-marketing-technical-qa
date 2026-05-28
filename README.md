# Email Marketing Technical QA Assistant

A smart Chrome extension that performs automated Quality Assurance (QA) checks on email marketing campaigns (specifically tailored for the Flashy platform) directly within the Gmail web interface.

The extension injects a convenient side panel into Gmail, analyzes the email's content, and verifies that it meets strict formatting, tracking, and legal standards before it reaches your customers.

## 🚀 Tests Performed

The extension runs a comprehensive suite of 7 automated tests on the currently opened email:

1. **Subject Line Validation**
   - Verifies that the subject line contains the mandatory keyword "פרסומת" (Advertisement), as required by Israeli consumer protection law.
2. **Body Structure Detection**
   - Ensures the email body container is properly rendered in Gmail's DOM.
3. **UTM Content Tracking**
   - Validates that all external links contain a valid `utm_content` parameter (e.g., `logo`, `hero`, `cta`, `product1`).
   - Automatically exempts specific domains (social media, messaging apps) and functional links (unsubscribe, terms of service, privacy policy).
4. **Broken Links Detection**
   - Scans for missing, empty, or placeholder `href` attributes (e.g., `#`) on all anchor tags.
5. **Image Alt Text Validation**
   - Ensures all images have a non-empty `alt` attribute for accessibility and fallback scenarios.
   - Smartly ignores 1x1 tracking pixels and Gmail's inline emojis.
6. **Image Link Wrapping**
   - Verifies that visual elements (images) are wrapped within clickable anchor tags.
7. **Personalization Tags & Placeholders**
   - **Broken Tags:** Detects asymmetric or malformed Flashy/Jinja tags (e.g., `{name}}` or `{{name}`).
   - **Glued Tags:** Identifies tags without proper whitespace around them, which fail to render in Flashy.
   - **Internal Placeholders:** Catches leftover internal Hebrew placeholders (e.g., `{שם}`, `(דינמי)`) that should not be visible to real users.
   - **Unrendered Tags:** Warns if valid template tags (`{{ var }}`) are visible, suggesting the template engine failed to substitute them.

## ⚠️ Limitations

- **Gmail DOM Dependency:** The extension relies on Gmail's specific DOM structure and CSS classes (e.g., `a3s`, `hP`). If Gmail deploys an update that alters these class names, the extension's selectors in `config.js` will need to be manually updated.
- **Iframe Content:** Gmail occasionally renders very long or clipped emails inside an `<iframe>` ("View entire message"). The extension currently does not scan or inject styles into these iframes.
- **Platform Specificity:** The UTM parameters, personalization tags syntax, and legal requirements are specifically tailored for the Flashy marketing platform and the Israeli market.

## 🛠️ How to Use

1. Open Gmail in your Chrome browser and navigate to the email campaign you want to test.
2. Click the **QA Gmail QA Assistant** extension icon in your Chrome toolbar.
3. A side panel will appear on the screen, running the automated tests instantly.
4. **Review Results:** The panel will display a checklist of passed, failed, and warning states.
5. **Visual Highlighting:** Problematic elements (like missing alt tags or broken links) will be highlighted with a solid red border directly inside the email body.
6. **Dark Mode Testing:** Use the "Dark Mode" toggle within the panel to instantly preview how your email renders on a dark background.

## 💻 Installation for Developers (Local)

1. Clone or download this repository to your local machine.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** using the toggle in the top right corner.
4. Click the **Load unpacked** button.
5. Select this project's directory.
6. The extension is now installed and ready to be used in Gmail.
