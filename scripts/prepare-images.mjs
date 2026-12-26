import { copyFile, link, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import aliases from "../src/data/image-aliases.json" with { type: "json" };
import { fileURLToPath } from "node:url";
import { imageMetadata } from "astro/assets/utils";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { parse } from "parse5";

// 只处理相册列表。保留原图作为高像素密度候选和查看器链接。
async function gallerySources(root, input, width, src) {
  const candidates = [];
  for (const size of [480, 800]) {
    if (size >= width) continue;
    const { data, info } = await sharp(input).autoOrient().resize({
      width: size, withoutEnlargement: true
    }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    if (data.length >= input.length || info.width !== size) continue;
    const hash = createHash("sha256").update(data).digest("hex").slice(0, 20);
    const url = `/gallery-thumbs/${hash}.webp`;
    await writeFile(join(root, url), data);
    candidates.push(`${url} ${size}w`);
  }
  if (!candidates.length) return "";
  candidates.push(`${encodeURI(src).replaceAll(",", "%2C").replaceAll("&", "&amp;")} ${width}w`);
  return candidates.join(", ");
}

export async function prepareImages({ dir, logger }) {
  const root = fileURLToPath(dir);
  // 任意静态服务器都能响应历史链接，不依赖部署平台的重定向规则。
  for (const [legacy, source] of Object.entries(aliases)) {
    const target = join(root, legacy);
    await mkdir(dirname(target), { recursive: true });
    try {
      await link(join(root, source), target);
    } catch (error) {
      if (!["EXDEV", "ENOTSUP", "EPERM", "EACCES", "ENOSYS"].includes(error.code)) throw error;
      await copyFile(join(root, source), target);
    }
  }
  const sizes = new Map();
  const previews = new Map();
  await mkdir(join(root, "gallery-thumbs"), { recursive: true });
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
          const gallery = attrs.class?.split(/\s+/).includes("scrap-image-file") && !attrs.srcset;
          const input = !sizes.has(src) || (gallery && !previews.has(src)) ? await readFile(imagePath) : null;
          if (!sizes.has(src)) {
            sizes.set(src, await imageMetadata(input, src));
          }
          const { width, height } = sizes.get(src);
          if (gallery) {
            if (!previews.has(src)) previews.set(src, await gallerySources(root, input, width, src));
            const sources = previews.get(src);
            if (sources) additions.push(`srcset="${sources}" sizes="auto, (max-width: 560px) 100vw, 50vw"`);
          }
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
