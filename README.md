# PageMeter

## 后端部署

点击下方按钮一键部署 CloudflareWorkers 后端，该后端同时包括 [Blog-Like](https://github.com/2010HCY/Blog-Like) 的点赞 API 功能。

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/2010HCY/PageMeter)

部署好后在设置里添加 D1 数据库绑定，然后在数据库控制台输入以下内容初始化数据库

```
CREATE TABLE IF NOT EXISTS Post (
    Url TEXT PRIMARY KEY,
    VisitCount INTEGER NOT NULL DEFAULT 0,
    VisitorCount INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS Site (
    Domain TEXT PRIMARY KEY,
    VisitCount INTEGER NOT NULL DEFAULT 0,
    VisitorCount INTEGER NOT NULL DEFAULT 0,
    Likes INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS Likes (
    Url TEXT PRIMARY KEY,
    Likes INTEGER NOT NULL DEFAULT 0
);
```

如需限制跨域访问，可在 Worker 设置中添加名为 `CORS` 的环境变量。值可用逗号或空格分隔多个域名，也支持 `*.example.com` 形式的通配子域名；设置为 `*` 或不设置该变量时允许所有来源。例如：

```
example.nat, *.example.com
```

如需自定义 Worker 的 API 路径，可添加以下环境变量自定义：

| 变量 | 默认值 |
| ---- | ------ |
| `LikeAPI` | `/api/like` |
| `VisitorCountAPI` | `/api/visitor-count` |

Worker 会按请求路径与变量区分点赞和访问统计请求。未设置变量使用默认路径 `/api/like` `/api/visitor-count`。

## 前端部署

```html
<script src="count.js"></script>
```

下载仓库根目录的 `count.js` 并在页面上引入，然后在页面中需要显示统计值的地方放置以下元素：

```html
<span id="PageMeter_site_uv"></span>
<span id="PageMeter_site_pv"></span>
<span id="PageMeter_page_uv"></span>
<span id="PageMeter_page_pv"></span>
```

四个 ID 分别对应的数据是：

| ID                | 对应的数据  |
| ----------------- | ----------- |
| PageMeter_site_uv | 全站 UV     |
| PageMeter_site_pv | 全站 PV     |
| PageMeter_page_uv | 当前页面 UV |
| PageMeter_page_pv | 当前页面 PV |

未放置的元素会被忽略，你也可以四个都不放，这样JS就会只记录访问量数据发送到后端不会再页面上显示

未修改的情况下JS每次页面加载会向 `/api/visitor-count` 发 POST，可修改JS头部 `ApiUrl` 自定义后端位置。

```
(function () {
  const ApiUrl = '/api/visitor-count';  // 在这里修改后端位置
  const SiteKey = 'SiteUV';
  const Target = window.location.hostname + window.location.pathname;
  const PageKey = window.location.pathname;
```

