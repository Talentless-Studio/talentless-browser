# Talentless Browser · Snapshot lab

**The button still exists. Does it still fix the right bug?**

A tiny offline inbox runs the [DOM snapshot engine](inpage.ts) from Talentless Browser. Each row has a **Fix** button. We save the second one, shuffle the inbox and see which record would receive the click.

![After the list reuses its buttons, e2 belongs to Clipped subtitle. The saved click is skipped.](preview.png)

## Try both swaps

From this directory on `main`, run the following with Node 24. It needs no dependencies or server.

```sh
node build.mjs
```

Open the rebuilt **demo.html** in a browser. The [original v0.1.0 download](https://github.com/Talentless-Studio/talentless-browser/releases/download/v0.1.0/demo.html) and the file before rebuilding show only the first experiment with label changes.

1. Find **Missing badge** in row 2. Its button has reference `e2`.
2. Choose **Move rows**, then **Try saved e2**. The whole row moved. Missing badge is now done.
3. Choose **Reset**, **Reuse buttons**, then **Try saved e2**. The order looks the same as in step 2. This time the action is skipped. Both bugs are still open.

| After the swap | Row 1 | Row 2 | Saved reference |
| --- | --- | --- | --- |
| Move the DOM nodes | Missing badge · e2 | Clipped subtitle · e1 | Matches |
| Change the records in place | Missing badge · e1 | Clipped subtitle · e2 | Wrong record |

You can also click any **Fix** button directly. **Look again** shows what changed since the last snapshot. A second reader powers the reference map so it never consumes the first reader’s diff.

## Where the check lives

The engine resolves the reference to an element. The [inbox](demo.template.html) separately saves a fictional record ID. Before using the saved button it checks the current row’s `data-record`. Try giving both bugs the same title. The IDs still distinguish them.

A real list can refresh again between a read and a write. For actions with consequences the service can check the expected ID and version when committing the update. For a Python example with missing and duplicate IDs, see [Talentless Control](https://github.com/Talentless-Studio/talentless-control/blob/main/identity.py).

This example has no browser profile, login, extension, remote control or model connection. Please use invented data when sharing examples. Page text, URLs and field values can contain sensitive information.

---

[More open source from Talentless Studio](https://github.com/Talentless-Studio)
