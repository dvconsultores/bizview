# Company logo

## What it is for

Puts your company's logo across the whole installation: the side menu, the phone top bar, the
sign-in page, shared dashboards, the PDF, emails and the browser tab. It is an installation
setting: one image for everyone, with no restart and no server access.

## Who can use it

Only the **Superuser**.

## How to

1. Open [Open Appearance](app:/admin/apariencia).
2. Under **Company logo**, press **Upload logo** and choose the file. You see the preview on
   **Light background** and **Dark background** before anything else.
3. If your logo disappears on a dark surface, upload a second image with **Upload dark-theme
   version**; without one, the same image sits on a neutral background.
4. Choose the **Text beside the logo**: **Organisation name**, **Product name** or **Logo only**.
5. **Remove** goes back to the logo the server defines (`LOGO_URL`) or to the product tile.

## Options

- **Upload logo**: PNG, WebP, JPEG or SVG, up to 512 KB. Rasters must be at least 128 × 128 px;
  square or up to 4:1 wide is what looks best.
- **Upload dark-theme version**: optional; used only on dark surfaces.
- **Logo only**: for wordmarks that already spell the name; no text is drawn beside the logo.
- **Remove**: the uploaded logo goes and the server's logo or the product tile comes back.
- The installation logo never removes the product notice or the source-code link.
- The server resizes and re-encodes the image, so the stored file is not the original one, and the
  browser gets a new address every time the logo changes — the change shows at once.

## Common problems

- "The file is larger than the 512 KB limit": shrink the image or export it again.
- "Only PNG, WebP, JPEG or SVG are accepted": the type is read from the content, not the file name.
- "That SVG cannot be used": the file carries a script, an external reference or a
  `foreignObject`; export it without them.
- "The image is …; the minimum is 128 × 128 px": export it at a higher resolution.
- "set by the server": the installation has `LOGO_URL`; a logo uploaded here wins over it.

## Related

- Appearance
- Writing a theme
- Installation and settings
