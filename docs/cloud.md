# 小小的镜头 · 云端启用与迁移

[打开网站](https://q2671145117-gif.github.io/Childhood/#/) · [照片管理](https://q2671145117-gif.github.io/Childhood/#/admin)

已经使用云端后台，想把照片文件迁到中国内地？请看[阿里云 OSS 迁移和验证步骤](oss.md)。发布网页不会自动搬动照片。

**先备份本机内容。** 旧网站已经存进 Supabase 的照片无需再次上传。只有以前在新版后台存在浏览器里的照片、编辑和设置需要迁移。每个浏览器、设备、浏览器配置文件与微信内置浏览器的存储可能不同。

## 一次性启用

1. 在原来上传照片的浏览器打开「照片管理 → 本地档案 → 导出本机备份」。核对照片数及下载完成的 `.cil` 文件，分别备份有记录的浏览器。登录前和启用云端后也能导出。原件和文字没有加密，请离线妥善保管，不要提交到 GitHub。不要重置演示或清除浏览器数据。
2. 在**原有 Supabase 项目**核实旧 CMS 已安装到 `202612110005_restore_photo_subjects.sql`，且原有 `archive` 函数可匿名访问。备份后，在该项目的 SQL Editor 新建查询，将[新版增量 SQL](../supabase/migrations/202612120001_childhood.sql)完整粘贴并运行一次。不要重新执行旧迁移，也不用重新部署旧函数。若提示缺少依赖或对象已存在，请先查明项目版本，保留现有数据。脚本使用事务，失败会整体回滚。
3. 打开 [Childhood 的 Repository variables](https://github.com/q2671145117-gif/Childhood/settings/variables/actions)，从旧仓库复制下表三项同名的公开值。入口为 Settings → Secrets and variables → Actions → Variables → New repository variable。
4. 在 [Publish Childhood in Light](https://github.com/q2671145117-gif/Childhood/actions/workflows/pages.yml) 选择 Run workflow → main → Run workflow。更改变量本身不会触发部署。看 **Build Pages with public connection settings** 这一步，应出现「已启用云端档案」。测试步骤始终使用演示数据。此后在后台发布照片不需要重新部署。
5. 刷新网站。登录页应出现「管理员邮箱」，使用旧版账号和密码。登录后应看到「云端照片库」。使用另一个浏览器或手机无痕窗口检查已发布作品和日期相册。

| 变量名 | 从旧仓库复制的内容 |
| --- | --- |
| `VITE_SUPABASE_URL` | 项目地址，形如 `https://项目编号.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | 面向浏览器的 publishable key，或原项目使用的 anon JWT |
| `VITE_PUBLIC_ARCHIVE_URL` | 公开 JSON 的完整 HTTPS URL，一般是项目地址加 `/functions/v1/archive` |

三个值都会进入前端包。不要填数据库密码、后台用户密码、服务端密钥、令牌或带签名的链接。三个值都空时，发布的是**本机演示**，请勿在演示模式上传真实儿童资料。只填一部分或检测到特权密钥时构建会失败。云端模式下，公开档案读取失败会显示重试入口，不会把本机档案或演示作品混入公开展厅。未安装增量 SQL 时可读取原档案，但独立策展和本机导入不可用。

## 把本机档案带到云端

1. 登录后打开「本地档案」，使用当前浏览器的档案或「选择备份文件」。核对导入与回收站数量。若只想迁入照片，取消勾选「同时导入封面与文案」。勾选后会替换**新版策展草稿**，请先核对现有草稿。
2. 点「导入私密草稿」。原图单独存入私有存储，展示图重新压缩。保留拍摄日、分类、标题、说明、化名关系、回收站状态及有效封面顺序。原件、缩略图和本机编辑记录也在备份中。示例照片及对其所做的编辑只留在备份里，示例昵称不会自动建档。真实化名与示例重名时，请核对后重新关联。
3. 核对完成、重复和失败清单，网络恢复后点「重试失败项」。若已离开页面，可重新选择同份备份。服务端按文件内容查重，重复项保留已有云端照片、发布状态和文字，不覆盖原记录。引用云端回收站重复项的封面需核对后再保存。照片未全部成功时不替换策展草稿。确认云端数据之前请一直保留原浏览器和备份。
4. 新迁入内容默认私密。本地化名不会按同名直接关联旧站人物。核对日期、文字、图片中可识别信息和授权范围后，按下文分别发布照片、昵称和新版首页。导入过程不清空 IndexedDB，也不自动公开。

单张图片支持 JPG、PNG、WebP，上传处理上限为 64 MiB。迁移原件还受原项目的存储文件上限和剩余配额限制。原件可能含 EXIF 位置信息，只供管理员私密保存。日常批量上传沿用旧版五种 WebP 派生图的存储方式，原始相机文件请自行保留。

## 照片、昵称和首页的发布边界

- **照片管理**　批量上传时按相机当地日期归档，缺日期可一次补齐。勾选照片 → 发布 → 核对公开内容及授权 → 确认发布。访客刷新后可见。已打开的页面回到前台或每两分钟重新读取。文字和身份改动要重新发布，单独调整日期或展厅会同步调整已经公开的版本。
- **新旧网站共享照片与人物**　撤回、移入回收站和恢复都作用于同一份云端档案。恢复后为私密草稿。撤回会阻止新的公开图片请求，无法收回已加载、另存或截图的内容。
- **昵称管理**　照片授权与公开昵称分别确认。新版仅能授权自己创建且没有其他内容的昵称。旧档案和带成长文字的档案请在原管理端审核，以免连带发布其他资料。按旧系统规则，撤回昵称会同时撤回关联的公开照片。
- **封面与文案**　添加或排序封面，编辑简介、写给未来 → 保存草稿 → 发布首页。封面需先通过照片授权。没有有效公开封面时沿用原设计的默认开场样片，不自动选择最近上传的照片。撤回首页仅恢复新版默认开场及文字。展厅、日期相册和成长小册只读取真实公开档案。
- **登录**　采用已有 Supabase Auth 账号和 CMS 管理员名单。普通注册用户无管理权限。会话只保存在当前标签页的独立存储键中，使用后请退出登录。

## 技术边界与复测

适配依据为 [旧 CMS 的后端协议](https://github.com/q2671145117-gif/Childhood-in-Light/tree/8ade29f350420f7dd3f0a4087d66bec4ec18922a)。`src/cloud/catalog.ts` 只消费公开目录。摄影来源对应 `photographerType`，教师署名与儿童摄影者、作品创作者、出镜人物分别保留 `photographerLabel`、`photographerId`、`creatorId`、`subjectIds`。日期按 `takenAt` 关联相册。旧元数据随工作稿保留。使用 `cms_claim_photo_import`、`cms_save_items`、`cms_publish_upload`、`cms_change`、`cms_move_photos` 和 `cms_restore_photos`，写操作校验原版本。私有预览只用管理员认证下载，公开图片仍由原函数逐次核验。

增量 SQL 新建独立的 `cms_private.childhood_site`、读写和公开投影函数、`childhood-originals` 私有桶及限管理员的新增读写策略。公开投影再次筛选有效封面。原 CMS 账号、表结构、RLS 策略、存储桶、章节和旧站设置保持不变。Pages 只部署静态文件，不执行 SQL。

`npm test` 执行纯函数测试、类型检查、演示构建及 1440 / 390 宽度的 Chromium 回归。以下联调仅用于**独立的本机测试实例**，禁止指向正式项目。

1. 在临时 Supabase CLI 工作目录使用 API 端口 56321，依次安装旧版六份迁移及本仓库新增的 SQL，运行原版 `archive` 和其 `_shared` 依赖，沿用匿名函数设置。用两名虚构测试用户，只把其中一名加入测试库 `cms_admins`。
2. 在仓库外的测试环境文件中填入本机三项公开值及 `ADMIN_EMAIL`、`ADMIN_PASSWORD`、`GUEST_EMAIL`、`GUEST_PASSWORD`。脚本限定 `http://127.0.0.1:56321`。在空白实验库中用 `node --env-file=/tmp/child-lab/test.env tests/fixtures.mjs` 创建虚构样本一次，依赖 ImageMagick 的 convert。
3. 依次运行 `node --env-file=/tmp/child-lab/test.env tests/cloud.mjs` 和 `node --env-file=/tmp/child-lab/test.env tests/transfer.mjs`。需要系统 Chromium 和本机 57321、57322 端口。脚本会写入实验库私密样本并测试发布和撤回，两个测试共用隔离策展草稿，不要并行运行。
