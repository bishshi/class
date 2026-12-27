# 班级地图模块（MapLibre GL JS）

「我们的足迹」班级地图使用 MapLibre GL JS + 原生 DOM/CSS 实现，保留 Astro 静态站点与班级纪念设计语言。本文档说明数据来源与授权、隐私边界、交互、自动化流程、扩展接入与维护方式。

## 功能概览

- 现代 WebGIS 渲染：拖动、滚轮/双指缩放、缩放按钮、全屏、返回全国、平滑过渡、加载与失败提示。
- 多级行政区：全国边界、34 个省级行政区（含行政区内部省名标注，随缩放淡入淡出）、372 个地级行政区；地级边界按当前视野从本地分片懒加载。
- 动态聚合：同城多人合并为城市标记；不同城市按屏幕空间距离随缩放动态聚合，标记数字始终为聚合范围内的去重人数（不使用 MapLibre 默认 `point_count`）。
- 省份交互：悬停提示与高亮、点击省份定位并展示该省公开统计与城市列表；省份边界与省名标注共享 Feature State（优先使用 Feature State）。
- 可访问性：地图画布、搜索框（combobox/listbox 关联与 `aria-activedescendant`）、工具栏、聚合与城市标记均支持键盘聚焦与可见焦点环；选中城市、省份、清除选择、返回全国、切换连线会通过 `aria-live` 状态区播报；触控目标在粗指针设备上不小于 44px；正文与强调色对比度满足可读性要求。
- 搜索：按姓名、城市、省份、学校、专业/方向匹配公开资料，支持城市别名与省份+城市名简写（如「山西太原」「山西高平」）；全部 34 个省级行政区均可搜索定位（暂无公开同学的省份会显示空状态提示），支持中文输入法组合输入、模糊匹配、方向键/Enter/Escape 键盘操作。
- URL 分享：保存和恢复城市、省份、中心点、缩放、主题与纪念连线开关。
- 母校纪念连线：以高平市城市中心点作为纪念性示意起点，大圆弧曲线、流动虚线动画、按公开人数加权，选中城市时高亮；**不代表真实行程或迁徙路线，也不代表学校校区精确位置**。
- 主题：默认「纪念」主题（背景 `#F5F3E9`、陆地 `#F8FAF4`、边界 `#A3B9AA`、标记 `#27866B`、选中 `#E76F51`、水系 `#DCEBF1`、文字 `#19364A`），可切换「浅色」「深色」；仅在部署者配置合法瓦片源后显示「卫星」。
- 统计：公开人数、城市数、省级地区数、各省/城市人数排名与人数最多城市全部由生成脚本自动计算。
- 个人足迹由授权经历生成，可从城市名单或个人主页进入，支持时间轴、连线和分享。
- 降级：无 WebGL、地图引擎加载失败或超时、无 JavaScript 时展示城市名单备用视图。
- 响应式：桌面左图右面板，移动端纵向堆叠，适配触控与安全区域。

## 数据与授权

### 行政区边界

- 来源：`cn-atlas@0.1.2` 的 TopoJSON（随 npm 依赖安装到本地），由 `scripts/build-map-data.mjs` 在构建时转换为 GeoJSON。
- 数据说明：cn-atlas 标注为 2023 年、基于 ruiduobao/shengshixian.com 整理、ISC License。构建产物与页面署名均保留该来源说明。
- 坐标系：WGS84。本项目不使用 GCJ-02、BD-09 或任何需要偏移转换的坐标。
- 性质说明：边界数据仅用于班级纪念展示，**不是官方标准地图或合规测绘成果**，不用于导航、测绘或行政界线判定。
- 当前范围：全国、省级、地级三级边界。**项目不内置区县、道路、水系、建筑、绿地等详细数据，也不会为缺失数据虚构图层或内容**；这些图层通过下文「详细底图与 PMTiles 扩展」预留接口接入。

### 城市字典 `src/data/cities.json`

城市标记不直接存储坐标，而是通过六位行政区划代码关联到独立城市字典。字典由 `scripts/generate-cities-from-atlas.mjs` 从本地安装的 `cn-atlas` 生成，共 373 条，覆盖 34 个省级行政区下的 372 个地级/直辖行政单元边界要素（直辖市映射为北京 `110100`、天津 `120100`、上海 `310100`、重庆 `500100`），并额外收录高平市（`140581`，山西省，晋城 `140500`，同时作为母校连线示意起点）。

```json
{
  "code": "140100",
  "name": "太原",
  "fullName": "太原市",
  "province": "山西省",
  "provinceCode": "140000",
  "prefectureCode": "140100",
  "coordinates": [112.31606, 37.95912],
  "aliases": ["山西太原", "山西太原市", "山西省太原", "山西省太原市", "taiyuan"]
}
```

- 重新生成：`pnpm map:cities`。`pnpm map:build` 与 `pnpm map:validate` 会校验城市字典是否覆盖全部 cn-atlas 地级边界要素，缺失时失败并提示重新生成。
- `coordinates` 为 WGS84 `[经度, 纬度]`，只表示城市中心点近似值：北京与高平使用人工核验坐标，其余条目由 cn-atlas 行政边界最大多边形质心计算，仅用于纪念地图城市中心点示意，不是官方测绘、导航坐标或市政中心精确位置。
- `provinceCode` 为所属省级代码；`prefectureCode` 用于匹配 cn-atlas 地级边界（直辖市使用省级代码）。
- `aliases` 包含城市全称/简称、省份+城市名（如「山西太原」「山西省太原市」）、拼音及少量人工补充别名；输入支持空格和常见分隔符，填写到区县（如「山西省太原市小店区」）时会按最长的地级市名称前缀归到所属城市。
- 修改或补充城市后运行 `pnpm map:build && pnpm map:validate`。未知城市代码、重复代码、坐标越界、坐标系声明错误或未覆盖全部地级单元都会使构建失败，不会静默忽略。

### 成长足迹和授权

在 `src/data/people.ts` 中按同学维护 `map.locations`。以下为虚构示例，所有实际公开内容均须本人同意。

```ts
map: {
  enabled: true,
  locations: [
    { id: "home", type: "hometown", cityCode: "140581", visible: true },
    { id: "study-1", type: "undergraduate", cityCode: "140100",
      startYear: 2016, endYear: 2020, visible: true },
    { id: "master-1", type: "master", cityCode: "110100",
      startYear: 2020, endYear: 2023, visible: true,
      organization: "示例大学", organizationVisible: true },
    { id: "work-1", type: "work", cityCode: "310100",
      startYear: 2023, current: true, visible: true }
  ]
}
```

| 字段 | 约定 |
| --- | --- |
| `id` | 同学名下唯一，1–64 位小写字母、数字、下划线或短横线，首位须为字母或数字。仅供维护，不写入公开地图 |
| `type` | `hometown` 故乡最多一条。`undergraduate` 本科、`master` 硕士、`doctorate` 博士、`work` 工作均可多条 |
| `cityCode` | 城市字典中的六位字符串，地图只使用城市中心点 |
| `current` | 最多一条为 true，可以没有。不根据年份、学校或个人资料的 location 猜测 |
| `startYear`、`endYear` | 可选，1900 至 2100 的整数。结束年份不得早于开始年份，当前经历不填结束年份 |
| `visible` | 只有该项和总开关 enabled 均为 true 才公开。手工变更城市时须先撤下该项并重新取得授权 |
| `organization` | 可选，只有 organizationVisible 明确为 true 才进入地图、足迹搜索和时间轴 |

旧格式 `map: { enabled: true, cityCode: "110100" }` 兼容为一条 ID 和类型均为 `current` 的未分类当前点。不可同时写入 cityCode 和 locations。公开地图保留姓名、slug、头像、首字母、方向和关键词，不再从个人资料自动关联学校。常规个人主页和站内搜索仍按原规则展示原资料，包括 location 与 school。撤回足迹不会删除这些独立字段。

默认显示当前所在地。通过 `/map/?view=all` 或分类名切换范围，`/map/?view=all&person=student-a` 打开个人足迹。人数在城市、聚合标记、省份及全国各自按 slug 去重，经历数按条统计。个人视图只展示该同学的城市标记，顶部统计及排行榜仍为班级全部足迹。选择城市或返回全国可退出个人视图。

个人时间轴按开始年份排序，开始年份缺失的记录放在后面。仅连接相邻、有明确先后顺序且城市不同的公开经历。同年开始、明确重叠或缺开始年份的经历不推断连线。轨迹使用城市中心点之间的大圆弧，不代表实际行程。个人视图共用连线开关，关闭动画偏好下保持静态显示。

- 不采集浏览器定位，不展示住址、学校校区或实时位置；不基于未授权资料生成迁徙轨迹。
- 所有客户端渲染均使用 `textContent` / DOM API，不将个人资料拼接为 HTML，避免 XSS。

## 隐私与撤回

- 地图公开默认关闭，必须明确授权；城市变更不会自动延续原授权，必须重新填写有效城市代码并重新授权。
- 撤回授权：在 Issue 表单把 `mapAction` 设为 `revoke`，脚本会删除该同学的 `map` 配置；重新构建后其公开地图记录消失。若撤回后没有其他公开同学，地图页面显示空状态与空统计。
- 公开说明：撤回只能保证**合并后的站点生成物不再展示**。GitHub Issue、PR、提交历史、fork、缓存/CDN、浏览器访问缓存、离线 Service Worker 缓存及备份中仍可能保留历史记录，无法通过项目代码彻底删除；敏感信息不应提交到 Issue。
- 不向第三方地图服务发送个人资料；默认不发起任何第三方地图请求。只有部署者显式配置外部 PMTiles/卫星瓦片时，浏览器才会向该配置源请求瓦片（请求中不包含同学姓名或资料）。

## 目录结构

```text
src/
|-- data/
|   |-- cities.json                  # 自动生成：全国地级及以上城市字典与别名（WGS84 城市中心点）
|   |-- people.ts                    # 同学资料与 map 授权字段
|   |-- class-map.ts                 # 运行时导出（数据、统计、母校起点）
|   |-- class-map.generated.json     # 自动生成：公开地图数据与统计
|   |-- province-index.generated.json# 自动生成：省级索引、bbox 与内部标注点
|   `-- map-manifest.generated.json  # 自动生成：数据版本与按省地级分片地址
|-- lib/map/
|   |-- types.ts                     # 共享类型
|   |-- config.ts                    # 外部瓦片/PMTiles 环境变量读取与 URL 安全清洗
|   |-- themes.ts                    # 主题色板与 MapLibre style 生成
|   |-- clustering.ts                # 屏幕空间聚类与人数汇总
|   |-- markers.ts                   # HTML Marker 与聚合标记管理
|   |-- layers.ts                    # 辅助函数（bbox、地级代码候选）
|   |-- interactions.ts              # 缩放限制、URL 状态解析/回写、动效偏好
|   |-- search.ts                    # 公开搜索索引与模糊匹配
|   |-- search-ui.ts                 # 搜索框与键盘交互
|   |-- panel.ts                     # 城市/省份信息面板渲染
|   |-- trails.ts                    # 大圆纪念连线生成
|   `-- engine.ts                    # 地图编排、事件与降级
|-- components/map/                  # 地图页面组件
|-- pages/map.astro                  # 地图页
`-- styles/map.css                   # 地图主题与响应式样式
scripts/
|-- generate-cities-from-atlas.mjs   # 从 cn-atlas 生成全国城市字典与别名
|-- build-map-data.mjs               # 边界转换、数据校验、统计生成
|-- update-people-from-issue.mjs     # Issue 表单更新脚本
|-- lib/city-lookup.mjs              # 城市名/别名/代码解析器
`-- map-tests/                       # 单元与流程测试
tests/e2e/                           # Playwright 桌面与移动视口浏览器验收
playwright.config.ts                 # Playwright 配置（自动启动本地预览）
public/maps/boundaries/              # 生成的 GeoJSON 边界与省名标注点（本地优先）
```

数据、渲染、交互与面板逻辑分离；GeoJSON 边界不打包进 JS，由浏览器按需请求。

## 交互与行为细节

- 缩放范围：基础底图为 `2.8`–`8.2`，默认全国视角，二维俯视，禁用旋转与倾斜；当部署者配置了合法 PMTiles 详细底图（raster 类型，或 vector 类型且指定了 source-layer）时，最大缩放放宽到 `14` 以显示道路和建筑层级，PMTiles 初始化失败回退基础底图时恢复为 `8.2`。
- 缩放至 `4.3` 级后按当前视野最多加载 4 个省级分片的地级边界；点击城市/省份时优先加载对应省份分片。地级加载失败只记录警告，不影响基础地图。
- 省份填色、边界与选中态使用 Feature State（`hover`、`selected`、`hasClassmates`）；省名标注同步响应悬停/选中态，切换主题后重新应用。
- 省名标注点由构建脚本为每个省级行政区选取：优先使用最大多边形质心，质心落在凹形边界外时退回内部网格搜索，保证标注点位于行政区内部；数据输出到 `province-labels.geojson`，不引入外部标注服务。
- 标记与聚合标记为可聚焦按钮；聚合数字为聚合范围内的去重人数，`aria-label` 同时说明城市数与人数。点击聚合标记会放大至展开；若城市过近则额外推进缩放。
- 移动端触控使用 `cooperativeGestures`（双指操作）避免页面滚动被地图劫持。
- 连线动画在 `prefers-reduced-motion`、页面不可见或未显示连线时自动停止。
- 搜索会清空输入并关闭结果，平滑定位城市/省份，同步面板并高亮命中同学；省份搜索会进入省份面板。
- 点击地图空白区域会清除当前选择但不移动视角；「全国」或重置按钮回到全国视角并清除选择。
- 分享链接通过 `history.replaceState` 写入 `city`、`province`、`lng`、`lat`、`z`、`theme`、`trails`；默认主题「纪念」和默认连线开启不写入 URL。城市搜索定位会写入 `lng`/`lat`/`z`。

## 主题与样式

- 默认主题「纪念」、可选「浅色」「深色」；「卫星」仅在配置 `PUBLIC_MAP_SATELLITE_TILES_URL` 后出现在切换器中，URL 中的无效主题会回退到「纪念」。
- 主题色板集中在 `src/lib/map/themes.ts`，并映射为 `.cm-app` 上的 CSS 变量供 DOM 标记、工具栏与面板复用。
- 地图样式不依赖外部 glyph 服务：省名标注使用 MapLibre 本地 CJK 字形渲染（`localIdeographFontFamily` 指向本机中文字体回退列表），样式不配置 `glyphs` URL，因此不会向第三方字体服务发送请求。
- 省名标注层 `province-label` 在缩放 `2.9–6.8` 间显示，字号随缩放从 10px 平滑增大到 14px 左右，并在接近地级视角时淡出，避免遮挡城市标记；无公开同学的省份同样显示名称，与搜索覆盖全部 34 个省级行政区保持一致。

## 详细底图与 PMTiles 扩展

项目不内置也不伪造详细地理数据；如部署者拥有合法授权、来源与坐标系均核验过的数据，可通过环境变量接入：

| 环境变量 | 说明 |
| --- | --- |
| `PUBLIC_MAP_PMTILES_URL` | PMTiles 地址（`https://`、localhost/127.0.0.1 的 `http://` 或同源 `/` 路径）。未配置时不加载 `pmtiles` 协议。 |
| `PUBLIC_MAP_PMTILES_TYPE` | `vector`（默认）或 `raster`。 |
| `PUBLIC_MAP_PMTILES_ATTRIBUTION` | 详细数据署名与授权说明（必填建议）。 |
| `PUBLIC_MAP_PMTILES_LAYER_ROADS` | 矢量瓦片中道路图层 source-layer 名称；配置后添加道路图层（缩放 ≥ 9）。 |
| `PUBLIC_MAP_PMTILES_LAYER_WATER` | 水系面 source-layer 名称；配置后添加水系面图层（缩放 ≥ 5）。 |
| `PUBLIC_MAP_PMTILES_LAYER_GREEN` | 绿地 source-layer 名称；配置后添加绿地图层（缩放 ≥ 5）。 |
| `PUBLIC_MAP_PMTILES_LAYER_BUILDINGS` | 建筑 source-layer 名称；配置后添加建筑图层（缩放 ≥ 11）。 |
| `PUBLIC_MAP_SATELLITE_TILES_URL` | 卫星栅格瓦片模板或 TileJSON 地址；配置后启用「卫星」主题。 |
| `PUBLIC_MAP_SATELLITE_ATTRIBUTION` | 卫星影像署名。 |

- 仅当配置 `PUBLIC_MAP_PMTILES_URL` 且至少一个 source-layer 或 `PUBLIC_MAP_PMTILES_TYPE=raster` 时才添加详细图层：`raster` 类型只需配置 `PUBLIC_MAP_PMTILES_URL` 与 `PUBLIC_MAP_PMTILES_TYPE=raster` 即可显示整幅底图；`vector` 类型必须至少配置一个 `PUBLIC_MAP_PMTILES_LAYER_*`，否则不添加详细图层也不放宽缩放范围。矢量源默认通过 `pmtiles://` 协议加载，依赖 Range 请求，Service Worker 对 `.pmtiles` / Range 请求直接绕过缓存。
- 地址在 `src/lib/map/config.ts` 中清洗；拒绝 `javascript:`、`data:` 或非 localhost 的 http 地址。若 PMTiles 协议初始化失败会回退为基础底图。
- 接入前必须确认数据授权、坐标系（需转换为 WGS84 或明确与底图一致）、层级与 attribution；与现有纪念主题的配色可按 `themes.ts` 的 `detailLayersFor` 扩展。
- 区县数据预留：可在 `src/lib/map/layers.ts` 增加辅助函数，在 `scripts/build-map-data.mjs` 生成按需分片，并在 `themes.ts` 添加 fill/line 图层；当前未实现，因为缺少合法且已核验的数据源。

## 自动化维护

### 本地命令

```bash
pnpm map:cities     # 从 cn-atlas 重新生成全国城市字典 src/data/cities.json
pnpm map:build      # 校验 people/cities 并生成边界、公开数据、索引与 manifest
pnpm map:validate   # 校验生成物是否为最新（CI/提交前）
pnpm map:test       # 运行地图模块、构建与 Issue 更新脚本测试
pnpm exec astro check
pnpm build          # prebuild 自动执行 map:build
pnpm exec playwright install chromium  # 首次运行浏览器验收前安装 Chromium
pnpm map:e2e        # 构建后运行 Playwright 浏览器验收（桌面 + 移动视口）
```

`pnpm dev`、`pnpm build`、`pnpm build:protected` 的 `pre*` 钩子会自动执行 `map:build`。

### `build-map-data.mjs` 校验内容

- `cities.json` 的 `coordinateSystem` 必须为 WGS84；代码/名称/省份等必填；六位代码不重复；坐标在合法经纬度范围内；必须覆盖全部 cn-atlas 地级边界要素对应的 `prefectureCode`。
- `people.ts` 的 `slug` 必须唯一且通过小写字母/数字/短横线格式校验；`map.enabled=true` 时必须有合法城市代码且存在于字典。
- 计算数据版本（12 位哈希），生成带 `?v=` 的边界 URL；`--check` 会统一换行符后比较所有生成物（含 34 个地级分片），任何不一致均失败。
- 统计按公开人数汇总；并列时按名称排序，统计同学人数时按 slug 去重。

### Issue 表单与更新脚本

首次提交请用「更新『如今的我们』」创建个人资料，合并后再用个人页的 slug 维护足迹。合并前，维护者须核对提交者身份与授权范围，自动化仅校验表单和数据。

#### 添加或批量更新成长足迹

在一张 Issue 中填写故乡、本科、硕士、博士、工作中的一至五段，每类最多一段。同学可从「如今的我们」页面进入表单。一次通过校验后生成一个 PR。

- **跳过阶段**时整段留空，所有选项均不勾选。填写的阶段按整段替换，可选年份和单位留空会清除该段原值。
- **经历 ID** 留空时，同类已有一段就更新它，没有就以类型加 `-1` 新建，例如 `master-1`。同类已有多段必须指定 ID。填写新 ID 即追加，禁止复用其他类别的 ID。故乡仍限一段。
- **授权**按阶段分别勾选。每个填写的阶段必须提供城市并授权公开，包含单位时还须勾选该段的单位授权。最多勾选一处当前所在地。设置新当前点会替换旧版未分类当前点，原有已分类经历保留为历史。更新原当前段时未勾选当前会取消其当前标记。
- **校验失败**时整批不写入。修正原 Issue 即可重新运行。撤回请使用单段表单，不要通过清空某阶段尝试删除记录。

#### 编辑或撤回单段成长足迹

1. 填个人页 slug 和经历 ID。新增选 `add`，替换选 `update`，替换时未填的可选内容会清空。两者均须重新勾选授权，单位另需勾选。仅当前所在地选 `current`，或在分类经历中勾选 isCurrent。
2. 设为当前后，旧的未分类当前点会被替换，旧的已分类经历取消当前标记。此前总开关关闭时，其他旧记录保持隐藏。
3. 单段撤回使用 `remove` 和 ID，撤回全部用 `revoke-all`。撤回不要求填写城市和年份。
4. 已有多段结构时，普通资料表单使用 keep 并留空 mapCityCode。更改 location 会隐藏原当前经历，其他已授权记录保留。普通表单 revoke 会删除全部地图配置。

以下单城市操作适用于旧版条目或新建同学资料。


`.github/ISSUE_TEMPLATE/people-update.yml` 与 `scripts/update-people-from-issue.mjs` 支持：

- 新增 / 修改：以 `slug` 为唯一标识。
- 字段语义：未填写/留空的可选字段（`photo`、`contact`）在修改时保持原值；`clearFields` 显式列出字段名才会清空；修改时填写新值则覆盖。
- `mapAction`：
  - `keep`（默认）：保持原地图授权；若 `location` 或 `mapCityCode` 发生变化则强制关闭公开，等待重新授权；`location` 改变但未提供新城市代码时清空旧 `map` 配置。
  - `enable`：必须勾选 `mapConsent` 并填写有效 `mapCityCode`；城市变更时同样要求提供有效城市代码并重新授权。
  - `revoke`：删除 `map` 配置，忽略城市代码，重新构建后不再公开。
- 新增同学默认不公开地图；填写 `mapCityCode` 但未授权时只保存为 `{ enabled: false, cityCode }`。
- `mapCityCode` 同时接受六位城市代码与城市名：如「山西太原」「山西省太原市」「山西 太原」「太原」「太原市」「山西省太原市小店区」都会解析为 `140100`（山西省太原市）；也支持拼音（如 `taiyuan`）与高平别名（如「晋城高平」）。脚本会把解析出的规范六位代码写入 `people.ts`，并在日志中说明转换结果。仅填写省级名称（如「山西」「海南省」）、无法解析或存在歧义时会报错并提示补充具体城市名、完整城市名或代码；不会把省名前缀误解析为其他省份的城市。
- 校验：必填字段、slug 格式、城市名/城市代码可解析性与字典存在性、`clearFields` 仅允许 `photo`/`contact`。校验失败时不写入文件，workflow 在 issue 中回复错误日志且不创建 PR。
- workflow 在更新后执行 `pnpm map:build`、`pnpm map:validate`、`pnpm map:test` 与 `pnpm exec astro check`，再通过 `create-pull-request` 创建更新分支；PR 必须审核后合并，不直接推送 master。同一 Issue 的更新通过 `concurrency` 串行执行，避免并发写入同一分支。
- 仓库 CI（`.github/workflows/ci.yml`）会在 PR 与 master 推送时运行 `pnpm map:validate`、`pnpm map:test`、`pnpm exec astro check`、`pnpm build`，随后安装 Chromium 并运行 `pnpm map:e2e`（`tests/e2e/map.spec.ts`）。浏览器验收覆盖桌面与 Pixel 7 视口下的地图加载、搜索定位、省份与聚合交互、主题切换、连线开关、URL 恢复、键盘/ARIA 属性、响应式布局、无第三方地图请求以及 WebGL 不可用时的降级视图。

> 注意：编辑 issue 或重新提交会更新同一个 PR 分支（由 workflow 管理）。Issue 表单中的内容会进入 GitHub 历史，请勿提交不愿长期保留的信息。

## 性能与 PWA

- MapLibre GL JS 与 PMTiles 均动态 `import()`，分别拆分为独立 chunk（`maplibre-gl`、`pmtiles`）；Worker 通过 Vite `?url` 资源路径显式加载。
- `scripts/build-pwa.mjs` 不会预缓存地图数据、MapLibre/PMTiles chunk 与 Worker；包含公开名单的 ClassMap 入口也仅在访问地图时加载。地图页面参与缓存版本计算，名单变化时新 Service Worker 激活后清理旧版本运行时缓存。
- `public/sw.js` 对 `/maps/` 下 GeoJSON 采用网络优先 + 已访问缓存回退；`.pmtiles`、`.pmtiles.json` 与带 `Range` 的请求直接绕过 Service Worker 缓存；运行时缓存最多保留 80 条记录，超出后按插入顺序淘汰最早条目。
- 地级边界按省分片并在需要时加载；边界数据由 TopoJSON 转换并保留原始坐标精度，未做可能破坏边界的激进简化。
- 移动端使用较小的地图高度与堆叠面板，地图在元素尺寸变化时调用 `resize()`。

## 降级与错误处理

- 初始化前检测 WebGL；不可用时不加载 MapLibre，直接展示错误提示与城市名单备用视图。
- 动态导入失败、MapLibre 初始化异常或 15 秒加载超时，会清理地图实例并展示错误提示、重试按钮与备用名单。
- 地级分片加载失败只影响细边界，不阻断交互。
- 未启用 JavaScript 时通过 `<noscript>` 展示城市名单；`noscript` 隐藏搜索、缩放与加载动画。

## 已知限制

- 目前只有全国/省/地级边界，无内置区县、道路、水系、建筑、绿地；需要自行提供合法 PMTiles/瓦片源。
- 城市字典覆盖全国地级及以上行政区与高平市，但区县不单独建点，只有明确写出完整城市名后才能附加区、县、旗后缀，不核验区县隶属关系。单独填写区县或有歧义的省名简称时请改填城市代码；地图搜索索引仍只包含有公开同学的城市条目与全部省级行政区。
- 城市字典中除北京、高平外的坐标由行政边界最大多边形质心计算，是城市中心点近似值，不是测绘级坐标或市政中心精确位置；母校连线起点也是高平市城市中心点示意。
- 卫星主题与 PMTiles 详细图层需要部署环境提供合法瓦片；本地未做真实第三方瓦片联调，相关配置仅通过单元测试验证样式生成。
- Service Worker 更新依赖构建版本号；极端情况下（浏览器缓存、CDN 缓存、离线缓存）撤回后的旧视图可能仍短暂存在，直到缓存刷新。
- Playwright 浏览器自动化验收覆盖 Chromium 桌面（1280×900）与移动视口（Pixel 7，约 412×915），使用无头软件 WebGL 渲染；真机触控手势、iOS Safari/Android WebView 的字体与性能表现尚未做真机测试。
