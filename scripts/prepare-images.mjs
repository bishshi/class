import { readFile, readdir, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { imageMetadata } from "astro/assets/utils";
import { parse } from "parse5";

export async function prepareImages({ dir, logger }) {
  const root = fileURLToPath(dir);
  const sizes = new Map();
  let count = 0;
  for (const file of await readdir(root, { recursive: true })) {
    if (!file.endsWith(".html")) continue;
    const path = join(root, file);
    let html = await readFile(path, "utf8");
    if (!html.includes("<img")) continue;
    const edits = [];
    async function visit(node, inArticle = false) {
      const attrs = Object.fromEntries((node.attrs ?? []).map(a => [a.name, a.value]));
      if (node.tagName === "img" && attrs.src?.startsWith("/assets/")) {
        const additions = [];
        if (!attrs.width && !attrs.height) {
          const src = decodeURIComponent(attrs.src.split(/[?#]/, 1)[0]);
          const imagePath = join(root, src);
          if (!relative(root, imagePath).startsWith("assets" + sep)) {
            throw new Error("无效图片路径 " + src);
          }
          if (!sizes.has(src)) {
            sizes.set(src, await imageMetadata(await readFile(imagePath), src));
          }
          const { width, height } = sizes.get(src);
          additions.push(`width="${width}" height="${height}"`);
        }
        if (inArticle && !attrs.loading) additions.push('loading="lazy"');
        if (inArticle && !attrs.decoding) additions.push('decoding="async"');
        if (additions.length) {
          edits.push([node.sourceCodeLocation.startTag.startOffset + 4, additions.join(" ")]);
        }
      }
      const article = inArticle || attrs.class?.split(/\s+/).includes("localized-article-body");
      for (const child of node.childNodes ?? []) await visit(child, article);
    }
    await visit(parse(html, { sourceCodeLocationInfo: true }));
    if (!edits.length) continue;
    // 仅插入属性，保留 Astro 输出的内联脚本、空白与转义。
    for (const [offset, attrs] of edits.reverse()) {
      html = html.slice(0, offset) + " " + attrs + html.slice(offset);
    }
    await writeFile(path, html);
    count += edits.length;
  }
  logger.info(`已优化 ${count} 个图片标签，读取 ${sizes.size} 张本地图片尺寸`);
}
