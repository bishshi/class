# 612 班级纪念站

这是一个用 Astro 搭建的班级纪念网站，用来保存毕业后的班级记忆：时间线、照片墙、同学近况、综合试卷和留言墙。

## 功能

- 首页：班级纪念入口、导航和基础统计。
- 三年时间线：记录高中阶段的重要片段。
- 照片墙：按专题整理课堂日常、班级活动、毕业当天和随手抓拍。
- 如今的我们：展示同学卡片和个人近况页面。
- 综合试卷：把纪念试卷做成网页，并保留 Word 原卷下载。
- 留言墙：接入 Twikoo 后可在页面中留言。
- 我们的足迹：基于 MapLibre GL JS 的班级纪念地图，支持多级行政区、动态聚合、搜索、主题、URL 分享与母校纪念连线；仅展示明确授权公开的城市中心点。
- 全站搜索：通过 Typesense 搜索并筛选时间线、照片、文章和同学公开资料。
- PWA：支持添加到主屏幕，并离线访问站点外壳及已浏览的同源内容。
- SEO：默认生产构建保留可读正文，并生成 canonical、结构化数据、`robots.txt` 与站点地图，便于搜索引擎抓取。
- 可选字体保护：需要降低静态内容被直接复制的风险时，可单独执行受保护构建。

## 技术栈

- Astro 7
- TypeScript
- 原生 CSS
- Twikoo 评论系统

## 快速开始

请使用 Node.js 26 及以上版本和 pnpm 10。

```bash
pnpm install
pnpm dev
```

本地开发服务启动后，按终端提示打开页面即可。

常用命令：

```bash
pnpm dev      # 启动开发服务器
pnpm build    # 构建适合搜索引擎抓取的静态站点到 dist
pnpm build:protected # 可选：构建带汉字字体混淆的版本
pnpm preview  # 预览构建结果
pnpm search:sync # 将公开内容同步到 Typesense
pnpm map:cities  # 从 cn-atlas 重新生成全国地级及以上城市字典与别名
pnpm map:build   # 校验地图数据并生成边界、公开数据与统计（predev/prebuild 会自动执行）
pnpm map:validate # 校验地图生成物是否最新
pnpm map:test    # 运行地图模块、构建与 Issue 更新脚本测试
pnpm map:e2e     # 运行 Playwright 桌面/移动视口浏览器验收（需先 pnpm build 与安装 Chromium）
```

构建时，照片墙会为本地大图生成 480 和 800 像素宽的 WebP 缩略图。部署时请包含 `dist/gallery-thumbs/`。后续构建在 `.tmp/gallery-cache/` 中查找原图内容、目标尺寸和编码配置一致的缩略图。清空缓存后会自动重新生成。使用临时构建环境时，需在各次构建之间保留这个目录才能复用缓存。

`pnpm build` 会在 Astro 构建完成后生成带内容版本号的 Service Worker，并预缓存页面、样式、脚本、应用图标和首页主视觉。照片等大体积资源采用访问后缓存，第三方接口始终走网络。地图的 MapLibre/PMTiles 懒加载 chunk、Worker 与 `/maps/` 数据不会预缓存。

## 班级地图

地图页位于 `/map/`，完整说明见 [`docs/class-map.md`](docs/class-map.md)：

- 数据：`src/data/cities.json` 由 `cn-atlas` 自动生成，覆盖全国 34 个省级行政区下的 372 个地级/直辖行政单元与高平市共 373 条城市字典（WGS84 城市中心点近似值）；`src/data/people.ts` 中支持 `map.locations` 多段经历和旧版单城市数据。总开关与单段均授权才公开，学校和单位须另外授权。修改后运行 `pnpm map:build`。
- 隐私：不采集定位、不展示住址或校区、不生成未授权轨迹；撤回授权（Issue 表单 `mapAction: revoke` 或删除 `map`）后重新构建即不再展示。历史提交、Issue、缓存仍可能保留旧记录。
- 多级行政区：由 `cn-atlas` TopoJSON 本地转换为 GeoJSON（全国/省级/地级），并生成 34 个省级行政区的内部省名标注点；省名使用本地 CJK 字形渲染，不请求外部 glyph 服务。边界非官方标准地图；不内置也不虚构区县、道路、水系等详细数据，可通过 `PUBLIC_MAP_PMTILES_*` / `PUBLIC_MAP_SATELLITE_*` 环境变量接入合法瓦片源，详见文档。
- 可访问性与验收：地图画布、搜索框、标记与面板支持键盘操作、焦点环和 `aria-live` 状态播报；`tests/e2e/` 使用 Playwright 在桌面与移动视口验收加载、搜索、省份/聚合、主题、连线、URL 恢复、第三方地图请求与 WebGL 降级。`pnpm map:e2e`（首次需 `pnpm exec playwright install chromium`）。
- 成长足迹默认显示当前所在地，也可以切换全部、故乡、本科、硕士、博士和工作。「添加或批量更新成长足迹」支持一次填写五个阶段，每段单独授权，整段留空保留原记录。「编辑或撤回单段成长足迹」支持追加、修改、单段撤回或全部撤回。个人主页同步展示已授权的时间轴。
- 自动化：`people-update` Issue 表单与 `scripts/update-people-from-issue.mjs` 支持新增/修改、清空字段、地图授权与撤回；`mapCityCode` 可填城市名（如「山西太原」「山西省太原市」）或六位代码，会自动规范为代码，未知城市名/代码会报错。城市变更不会自动延续授权，工作流在更新后执行 `pnpm map:build`、`pnpm map:validate`、`pnpm map:test` 与 `pnpm exec astro check` 再创建 PR。

`pnpm build:protected` 会额外混淆 `dist` 页面中的汉字并生成按需裁剪的 WOFF2 字体。该模式会降低搜索引擎理解正文的能力，不适合需要 SEO 的正式部署。字体混淆不修改源码，也不能替代访问控制或版权保护。

## Typesense 全站搜索

复制 `.env.example` 中的配置到本地 `.env`、`.env.local` 或部署平台的环境变量。`pnpm search:sync` 会自动读取这两个本地文件，且 `.env.local` 中的同名配置优先：

- `PUBLIC_TYPESENSE_*` 会进入浏览器，只能使用具有搜索权限的 Search-only Key。
- `TYPESENSE_ADMIN_API_KEY` 只用于同步索引，不能添加 `PUBLIC_` 前缀。

配置完成后直接执行，不需要在终端中逐个设置环境变量：

```bash
pnpm search:key
pnpm search:sync
pnpm build
```

`pnpm search:key` 使用 `TYPESENSE_ADMIN_API_KEY` 创建一个仅能搜索 `class_memories` 集合的只读密钥，并自动写入 `.env.local`。如果已经存在只读密钥，脚本会停止；需要轮换时使用 `pnpm search:key -- --force`。

同步脚本会在集合不存在时创建 `class_memories`，然后批量更新现有搜索文档。部署流程应在内容更新后先执行同步，再构建和发布站点。

## 项目结构

```text
.
|-- public/
|   `-- assets/              # 静态图片、试卷附件等资源
|-- docs/                    # 项目文档（班级地图说明等）
|-- public/maps/             # 自动生成的行政区边界 GeoJSON
|-- scripts/                 # 地图构建/测试与 GitHub Issue 自动更新数据脚本
|-- src/
|   |-- data/                # 站点内容数据
|   |   |-- site.ts          # 站点标题、导航、联系方式
|   |   |-- timeline.ts      # 时间线内容
|   |   |-- photos.ts        # 照片墙入口数据
|   |   |-- photo-topics/    # 各照片专题
|   |   |-- people.ts        # 同学资料
|   |   |-- exam.ts          # 综合试卷内容与评分配置
|   |   `-- messages.ts      # 留言墙文案与 Twikoo 配置
|   |-- layouts/             # 通用页面布局
|   |-- pages/               # 路由页面
|   `-- styles/              # 全局和页面样式
|-- astro.config.mjs
`-- package.json
```

## 内容维护

大部分网站内容都在 `src/data` 目录中维护。

- 修改站点名称、首页文案、导航和联系方式：编辑 `src/data/site.ts`
- 修改时间线：编辑 `src/data/timeline.ts`
- 修改照片墙专题：编辑 `src/data/photo-topics/*.ts`
- 修改同学资料：编辑 `src/data/people.ts`
- 修改试卷内容和答案：编辑 `src/data/exam.ts`
- 修改留言墙文案和 Twikoo 配置：编辑 `src/data/messages.ts`

新增静态资源时，放到 `public/assets` 下。页面中引用资源时使用以 `/assets/` 开头的路径，例如：

```ts
photo: "/assets/photos/example.jpg"
```

## 留言墙配置

留言墙使用 Twikoo。需要在本地或部署平台中配置环境变量：

```bash
PUBLIC_TWIKOO_ENV_ID=你的_Twikoo_envId
```

如果没有配置该变量，留言页会显示待配置提示，不会加载评论区。

## GitHub Issue 自动更新

仓库中包含用于收集内容更新的 Issue 模板和 GitHub Actions：

- `people-update`：根据 Issue 表单更新 `src/data/people.ts`
- `photo-update`：根据 Issue 表单更新对应的照片专题数据

提交或编辑对应 Issue 后，工作流会运行脚本并自动创建更新 PR，方便审核后合并。

## 构建与部署

执行：

```bash
pnpm build
```

构建产物会生成到 `dist/`。这个项目是静态站点，可以部署到 GitHub Pages、Vercel、Netlify 或任意静态资源服务器。

相册和文章使用同一张照片时，保留一份原图，并在 `src/data/image-aliases.json` 中记录旧地址到原图的映射。开发服务器会解析旧地址，生产构建会在 `dist/` 中为旧地址创建硬链接，文件系统不支持时改为复制。打包或上传时，部署工具可能把硬链接展开为独立文件。更新照片时请同步检查对应的文章和相册。

大图查看器使用本地依赖 `@fancyapps/ui`，首次打开大图时加载。若加载失败，普通图片链接会打开原图，首页随机照片会使用浏览器原生对话框。

部署前建议检查 `astro.config.mjs` 中的 `site` 字段，把它改成真实站点地址。
