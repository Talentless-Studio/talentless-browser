# Talentless Browser · Snapshot lab

**Fix the second bug. Which button changed?**

This is the page snapshot engine from Talentless Browser, paired with a tiny offline inbox. It shows the text an agent receives after a person changes the page.

[**Download the offline demo**](https://github.com/Talentless-Studio/talentless-browser/releases/download/v0.1.0/demo.html) and open it locally.

![Bug inbox and the first snapshot](preview.png)

## Build it yourself

Run `node build.mjs` with Node 24, then open `demo.html` in your browser. Everything runs inside that file. The six bugs are fictional.

1. Note the reference for **Missing badge**. Click its **Fix** button.
2. Compare the removed line with its replacement. Does the button keep its reference?
3. Click **Look again** without editing anything. Then click **Reset** to start over.

The engine reads visible DOM nodes and labels. It keeps a previous snapshot for each reader in the document. It can return the whole page when a change is too large. A new document starts over. References describe elements, so a virtualized row can change its meaning even if the DOM node survives.

Try adding a reordered list to the fixture. If a reference follows the wrong item, share a small HTML example built with made-up data.

The demo contains no browser profile, login flow, extension, remote control or model connection.

Use fictional data. Page text, URLs and field values can contain sensitive information. Never paste a private snapshot into a public issue.

---

[More open source from Talentless Studio](https://github.com/Talentless-Studio)
