# 小小的镜头 · Childhood in Light

一位幼儿园老师和孩子们共同取景的影像手记。

[进入展览](https://q2671145117-gif.github.io/Childhood/#/) · [找照片](https://q2671145117-gif.github.io/Childhood/#/find) · [照片管理](https://q2671145117-gif.github.io/Childhood/#/admin) · [云端接入、备份与发布指南](docs/cloud.md)

## 看展

- [首页](https://q2671145117-gif.github.io/Childhood/#/)的题字随封面显影。轻扫或用方向键换片，点序号展开底片，点播放键自动放映。向下滚动时，照片落到纸上，纸飞机沿着虚线飞过。时光长卷的两排照片自行向相反方向移动，可暂停或分别拖动。最后的相机、相纸、日历、书和信封都能打开。
- 同一拍摄日同时有老师和孩子的作品时，首页可「换个视角」。点「同一天，两种目光」带着眼前这一对照片进入观片台，也可从当天相册点「两种目光」。两卷胶片能分别滑动，横屏上下拨、竖屏左右拨。点「合看」把两张完整原幅印到一张纸上，点「选片」回到胶片。
- 首页光圈退场、封面清晰后，无声短片《纸飞机》自动淡入并循环播放。为首页发布自定义背景后，改为播放所选视频。点胶片按钮或换片可回到照片。减少动态效果、慢网、节省流量或浏览器限制播放时，点胶片按钮播放。配乐《明天见》和环境音由右上角的声波图标单独控制，浏览器会记住静音选择。直接打开其他展厅时，点声波开启。
- 换照片或展厅时乐曲继续，页面切到后台时暂停。窄屏从右上角菜单选择展厅与浏览方式。
- 点放大镜或按 `/` 找照片。可搜索日期、标题、署名和故事，组合多个关键词缩小范围。结果会标出匹配的字词或日期，也能在筛选出的照片里随机看一张。搜索只使用当前公开展览里的内容。

| 入口 | 还可以这样看 |
| --- | --- |
| [我的镜头 · 光廊](https://q2671145117-gif.github.io/Childhood/#/teacher) | 拖动、按方向键或自动漫游。点月亮熄灯。还可选[单幅](https://q2671145117-gif.github.io/Childhood/#/teacher/single)、[组照](https://q2671145117-gif.github.io/Childhood/#/teacher/spreads)或[总览](https://q2671145117-gif.github.io/Childhood/#/teacher/index)。 |
| [小小摄影师 · 晒照片](https://q2671145117-gif.github.io/Childhood/#/kids) | 把照片沿晾衣绳拨到眼前，试试「吹一阵风」。在[画布](https://q2671145117-gif.github.io/Childhood/#/kids/wall)上双指缩放、用小地图或日期定位。在[拾色](https://q2671145117-gif.github.io/Childhood/#/kids/colors)里点照片上的颜色，寻找相近的作品。[总览](https://q2671145117-gif.github.io/Childhood/#/kids/index)可调整排列密度。有公开署名时可按作者筛选。 |
| [我的镜头 · 穿行](https://q2671145117-gif.github.io/Childhood/#/teacher/passage) · [小小摄影师 · 穿行](https://q2671145117-gif.github.io/Childhood/#/kids/passage) | 让照片沿光轨展开。宽屏左右拖，竖屏上下滑，也可转滚轮、用方向键或自动穿行。点旁边的照片移到中央，点中央看原幅。 |
| [时光相册 · 年轮](https://q2671145117-gif.github.io/Childhood/#/dates) | 拨动刻度或选择拍摄日，切到[日历](https://q2671145117-gif.github.io/Childhood/#/dates/calendar)或[年鉴](https://q2671145117-gif.github.io/Childhood/#/dates/year)时，红书签标出选中的一天。日历里可以悬停预览、左右滑动翻月。点进当天可切换摄影来源、放映整天的作品。满 12 张时，可拖动刻度尺预览，松手定位。 |
| [成长小册](https://q2671145117-gif.github.io/Childhood/#/growth) | 可按年份翻页、改读长卷或启动成长放映。放映目录可直接跳到照片、手记或信件。长手记可以展开阅读全文。还没有个人小册公开时，「时光合辑」按时间串起每个拍摄日的公开封面。 |
| [写给未来](https://q2671145117-gif.github.io/Childhood/#/future) | 划过海面泛起涟漪，轻触纸船让它向前漂。轻触信封拆信，展开后可以阅读、打印或合上。 |

## 查看原幅和选片

打开原幅后，横扫或用方向键连续看，双击、双指或滚轮缩放。空格播放或暂停，`I` 看说明，支持全屏的浏览器可按 `F`。超过 24 张时点序号或按 `G`，输入张数先看小样，再跳转。点详情里的「看这一天」可打开当天相册。按 Esc 逐层返回。网络较慢时先显示同一张照片的预览，清晰图失败可重试。

点星星或按 `S` 把不同展厅的作品加入[我的放映室](https://q2671145117-gif.github.io/Childhood/#/screening)。放映可选每张 3、6.5、10 或 15 秒，按 `L` 熄灯或开灯。进入排序后可拖动或按住 Shift 配合方向键调整顺序。选片只存在于本次打开页面的内存中，刷新即清空，放映室的网址也不包含选片。展览撤回的作品会在档案更新后退出放映室。

## 本地运行与验证

使用 Node.js 24。执行 `npm ci` 后，`npm run dev` 启动开发服务器，`npm run build` 构建，`npm run preview` 预览构建结果。日常演示使用 `npm run dev -- --mode test`，不读取正式连接参数。

- `npm test` 运行单元测试、类型检查和演示构建，并在项目子路径上用 Chromium 验证桌面和手机流程、音乐起点与静音。最后用模拟接口检查云端首屏、撤回过滤和重试，不访问正式服务。优先使用 `CHROME_PATH` 或系统的 `/usr/bin/chromium`。没有系统浏览器时先运行 `npx playwright install --with-deps chromium`。
- `npm run test:rooms` 另测 5,005 张照片、472 个日期、手势、翻页、作品跨展厅切换、慢网、选片和历史返回。隔离的测试页面使用虚构数据。
- `npm run test:studio` 用模拟服务、项目短片和 FFmpeg 生成的测试片验证上传、发布、撤回、无障碍、视频复用与首页静音循环。可用 `FFMPEG_PATH` 指定程序。安装对应的 Playwright 浏览器后，设置 `PLANE_BROWSER=webkit` 或 `PLANE_BROWSER=firefox` 再运行 `node tests/plane.mjs` 可检查不同浏览器引擎。
- `node tests/mobile/gestures.mjs` 检查手机横竖屏，`node tests/speed/home.mjs` 以合成数据统计加载情况。另用 `deno test --no-config --no-lock --node-modules-dir=none tests/edge/oss.deno.ts` 在禁用网络和真实凭据的测试中核对 OSS SDK。首次需要下载 SDK。
- `npm run stationery` 在本机从站内题字、云层、季节插画和相机标志渲染链接明信片与主屏幕图标。渲染页不读取档案。GitHub Pages 的所有哈希地址共用同一张静态分享图。

## 管理

- [背景视频](docs/film.md)在管理页顶部。上传为私密草稿，选择展示位置与浓淡，核对授权后再发布。视频文件仍会带有原声和拍摄信息，建议先导出无声短片。
- [回收站永久删除](docs/trash.md)需独立安装，确认后同时清理选中照片及独占的云端文件。确认前可取消。不会删除其他照片共用的原件。
- 管理入口位于首页页脚、手机菜单和 `#/admin`。上传 JPG、PNG 或 WebP 时读取 EXIF 拍摄日期，缺少信息时需手动指定。云端成长小册按人物标识分别关联摄影者、创作者与出镜人物。选中照片可批量移动或移入回收站。
- 演示站的修改与上传原图保存在当前浏览器同源的 IndexedDB，刷新保留，同浏览器标签页可同步。清除站点数据、重置演示或浏览器回收空间会丢失本地修改。演示时不要使用真实儿童信息。在「本地档案」导出备份，切换云端后可以原地导入私密草稿。
- 云端使用原管理员登录和受保护的照片库。照片、昵称和新版首页分别确认授权，普通上传只保存为私密草稿。相片与原网站共享，首页策展独立。
- 可选用[阿里云 OSS 私有存储](docs/oss.md)。默认继续使用原存储，复制、验证和切换分开操作，保留源文件。

## 发布

仓库 `q2671145117-gif/Childhood` 通过 GitHub Actions 发布到 [小小的镜头](https://q2671145117-gif.github.io/Childhood/)。推送 main 或手动运行 Publish Childhood in Light，测试通过后发布 dist。资源路径为相对路径，页面使用哈希路由。公开照片由浏览器向档案接口请求。构建包不写入正式档案和浏览器里的本地修改。

## 示例与授权

25 张示例作品和纸飞机、蝴蝶两张手机竖版封面均为本项目通过 OpenAI 图像生成工具制作的虚构影像。姓名、日期、故事均为创作，儿童视角作品是模拟示例。相机、标题及涂鸦以 SVG 手绘。《纸飞机》是程序渲染的 8 秒无声短片。原创配乐《明天见》和环境音由浏览器实时合成，不加载外部录音。未使用参考站素材。Caveat 和 Cormorant Garamond 字体按 SIL OFL 使用，授权见 public/licenses。构建时 Vite 汇总第三方依赖许可，GSAP 采用其标准许可。
