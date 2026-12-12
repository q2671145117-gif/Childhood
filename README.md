# 小小的镜头 · Childhood in Light

一个幼儿园老师和孩子们共同取景的影像展览。使用 React、TypeScript、Vite、GSAP 和 Web Audio，无需连接数据库或提供密钥。

## 本地运行

使用 Node.js 24，执行 `npm ci` 和 `npm run dev`。生产构建使用 `npm run build`，预览使用 `npm run preview`。

`npm test` 先检查类型并构建，再在项目子路径上用 Chromium 验证桌面和手机宽度的用户流程。优先使用 `CHROME_PATH` 指定的浏览器或系统的 /usr/bin/chromium。没有系统浏览器时先运行 `npx playwright install --with-deps chromium`。

## 浏览与管理

- 封面支持左右滑动、方向键和原幅查看。右上角的声波图标可开启原创合成环境音。
- 我的镜头支持滚轮、拖动、方向键与进度尺。小小摄影师支持平移画布和按作者筛选。两个展厅均有网格索引。
- 时光相册可选月份和拍摄日，成长小册支持搜索化名和按年份筛选。原幅查看器可连续切换、双击或双指缩放，按 I 显示说明，Esc 逐层返回。
- 管理入口位于首页页脚、手机菜单和 `#/admin`。上传 JPG、PNG 或 WebP 时读取 EXIF 拍摄日期，缺少信息时需手动指定。成长小册按化名自动生成。选中照片可批量移动或移入回收站。
- 演示站的修改与上传原图保存在当前浏览器同源的 IndexedDB，刷新保留，同浏览器标签页可同步。清除站点数据、重置演示或浏览器回收空间会丢失本地修改。没有远程上传、管理员认证、跨设备同步或备份。不要使用真实儿童信息。正式使用前需另行配置私有存储、访问控制、家长授权、保留期限与备份。

## 发布

在独立公开仓库 Childhood-in-Light-63 的 Settings → Pages 中选择 GitHub Actions。推送 main 或手动运行 Publish Childhood in Light，测试通过后发布 dist。资源路径为相对路径，页面使用哈希路由。发布包只包含示例素材，不会带上任何本地修改。

## 示例与授权

25 张示例作品和纸飞机、蝴蝶两张手机竖版封面均为本项目通过 OpenAI 图像生成工具制作的虚构影像。姓名、日期、故事均为创作，儿童视角作品是模拟示例。相机、标题及涂鸦以 SVG 手绘。未使用参考站素材。Caveat 和 Cormorant Garamond 字体按 SIL OFL 使用，授权见 public/licenses。构建时 Vite 汇总第三方依赖许可，GSAP 采用其标准许可。
