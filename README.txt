雾溪县寻人信息网 - 原版界面云端同步版

文件：
- index.html：从你上传的原版 HTML 直接修改，保留原 CSS、页面结构、导航、列表、详情、分享图等。
- worker.js：Cloudflare Worker API，负责账号、登录、云端帖子读写。
- schema.sql：D1 数据库结构。
- wrangler.toml：Worker 配置模板。

部署步骤（Cloudflare 免费资源即可；本包不使用付费服务）：
1. 在 Cloudflare 创建一个 D1 数据库，名称建议 wuxi-info-db。
2. 打开 D1 的 Console，完整执行 schema.sql 中的 SQL。
3. 创建 Worker，名称 wuxi-info-api，把 worker.js 完整代码粘贴部署。
4. 在 Worker 的 Settings > Bindings 添加 D1 database，变量名必须为 DB，选择刚创建的数据库。
5. 复制 Worker 的 workers.dev 地址。
6. 打开 index.html，搜索 API_BASE，把 YOUR-SUBDOMAIN 替换成你自己的 Worker 子域名，例：https://wuxi-info-api.你的子域名.workers.dev。保存。
7. 把修改后的 index.html 上传到原 Netlify 站点（替换原 index.html）。Worker 单独部署，不要把 worker.js 当作网页上传。

验证：打开 Worker 地址应显示 JSON，server 为“雾溪县寻人信息网云端服务器”，database 为 true。然后打开网站注册账号，在发布页提交虚构测试内容；另一台设备刷新首页或等待约 20 秒，应能看到同一条内容。

说明：
- 账号密码在服务器端使用 PBKDF2-SHA256 派生后保存，不会保存明文密码。
- 帖子存放在 D1；页面每 20 秒自动同步一次列表。
- 仅允许虚构演绎内容。页面保留原站“纯属娱乐，虚构演绎，与任何现实人物或事件无关”声明；后端会拦截疑似电话号码、邮箱和身份证号码。不要上传真实人物照片或真实个人信息。
- 原版内置演绎数据继续保留在前端；新发布的数据存入云端。
- 当前版本照片以缩小后的 JPEG Data URL 存 D1，图片较多时可能增加数据库占用；没有接入 R2。
