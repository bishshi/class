import { copyFile, link, mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import aliases from "../src/data/image-aliases.json" with { type: "json" };
import { fileURLToPath } from "node:url";
import { imageMetadata } from "astro/assets/utils";
import sharp from "sharp";
import { createHash } from "node:crypto";
import { parse } from "parse5";

const cacheDir = fileURLToPath(new URL("../.tmp/gallery-cache/", import.meta.url));
const webpOptions = { quality: 82 };

async function thumbnail(input, key, size, stats) {
  const path = join(cacheDir, `${key}-${size}.webp`);
  try {
    const cached = await readFile(path);
    const meta = await sharp(cached).metadata();
    if (meta.width === size && meta.format === "webp") {
      stats.hits++;
      return cached;
    }
  } catch {
    // 缓存缺失或不可读时重新生成。
  }
  const { data, info } = await sharp(input).autoOrient().resize({
    width: size, withoutEnlargement: true
  }).webp(webpOptions).toBuffer({ resolveWithObject: true });
  if (info.width !== size) return null;
  stats.encoded++;
  try {
    const temp = `${path}.${process.pid}.tmp`;
    await writeFile(temp, data);
    await rename(temp, path);
  } catch (error) {
    stats.writeError ??= error;
  }
  return data;
}

// 保留原图作为高像素密度候选和查看器链接。
async function gallerySources(root, input, width, src, stats) {
  const key = createHash("sha256")
    .update(JSON.stringify(["autoOrient-v1", sharp.versions, webpOptions]))
    .update(input).digest("hex");
  const candidates = [];
  for (const size of [480, 800]) {
    if (size >= width) continue;
    const data = await thumbnail(input, key, size, stats);
    if (!data || data.length >= input.length) continue;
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
  const stats = { hits: 0, encoded: 0 };
  await mkdir(cacheDir, { recursive: true }).catch(error => { stats.writeError = error; });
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
          const gallery = !attrs.srcset && (Object.hasOwn(attrs, "data-preview") ||
            attrs.class?.split(/\s+/).includes("scrap-image-file"));
          const input = !sizes.has(src) || (gallery && !previews.has(src)) ? await readFile(imagePath) : null;
          if (!sizes.has(src)) {
            sizes.set(src, await imageMetadata(input, src));
          }
          const { width, height } = sizes.get(src);
          if (gallery) {
            if (!previews.has(src)) previews.set(src, await gallerySources(root, input, width, src, stats));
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
  if (stats.writeError) logger.warn(`缩略图缓存写入失败：${stats.writeError.message}`);
  logger.info(`缩略图复用 ${stats.hits} 张，新编码 ${stats.encoded} 张`);
  logger.info(`已优化 ${count} 个图片标签，读取 ${sizes.size} 张本地图片尺寸`);
}
