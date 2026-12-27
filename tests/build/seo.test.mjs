import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { parse } from "parse5";
import articles from "../../src/data/articles.generated.json" with { type: "json" };
import { site } from "../../src/data/site.ts";

const read = path => readFile(new URL("../../dist/" + path, import.meta.url), "utf8");
const byPath = new Map(articles.map(article => [article.path, article]));

test("站点地图与可收录页面一致，文章元数据使用原始标题和发布日期", async () => {
  const sitemap = await read("sitemap.xml");
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1]);
  const pages = [];
  const files = await readdir(new URL("../../dist/", import.meta.url), { recursive: true });
  for (const file of files.filter(name => name.endsWith("index.html"))) {
    const path = new URL("/" + file.slice(0, -"index.html".length), site.url);
    const html = await read(file);
    const doc = parse(html.slice(0, html.indexOf("</head>") + 7));
    const head = doc.childNodes.find(node => node.nodeName === "html").childNodes[0];
    const tags = head.childNodes.map(node => ({
      ...Object.fromEntries((node.attrs ?? []).map(attr => [attr.name, attr.value])),
      text: node.childNodes?.[0]?.value
    }));
    const property = key => tags.find(tag => tag.property === key)?.content;
    assert.deepEqual(tags.filter(tag => tag.rel === "canonical").map(tag => tag.href), [path.href], file);
    assert.equal(property("og:url"), path.href, file);
    const robots = tags.find(tag => tag.name === "robots");
    assert.ok(robots?.content, file);
    if (!robots.content.includes("noindex")) pages.push(path.href);

    const graph = JSON.parse(tags.find(tag => tag.type === "application/ld+json").text)["@graph"];
    const article = byPath.get(path.pathname);
    assert.equal(property("og:type"), article ? "article" : "website", file);
    if (article) {
      const entity = graph.find(item => item["@type"] === "Article");
      assert.equal(entity.headline, article.title, file);
      assert.equal(entity.datePublished, article.date, file);
      assert.equal(entity.image, property("og:image"), file);
      assert.equal(property("article:published_time"), article.date, file);
      assert.equal(entity.mainEntityOfPage["@id"], path.href + "#webpage", file);
    }
  }
  assert.ok(pages.length > 0);
  assert.deepEqual(urls.sort(), pages.sort());
  for (const article of articles) assert.ok(pages.includes(new URL(article.path, site.url).href), article.path);
});
