# 把照片文件迁到阿里云 OSS

**默认不切换。** GitHub Pages 只发布网页。新版后台登录后，只有配置迁移目标的项目能看到「迁移照片存储」。不需要把已有云端照片逐张传一遍。

| 阶段 | 照片上传 | 访客读取 |
| --- | --- | --- |
| 保持现状 | Supabase 私有桶 | 原公开接口按次鉴权 |
| 复制并核验 | 仍写入旧桶，建议暂停两站上传 | 由站主另行切换公开图片地址，可退回旧地址 |
| 正式启用 | 新版写入 OSS 私有桶 | 逐次鉴权后读取已核验文件，故障时尝试同路径旧副本 |

迁移范围包括 `cms-media` 的五种 WebP 文件和 `childhood-originals` 中已有的私密原件，也包括未发布和回收站中的文件。普通上传历来只存五种展示规格，请另存相机原片。其他桶、数据库、Auth 账号、策展配置和浏览器 IndexedDB 不搬动。目录仍由原 `archive` 服务生成。GitHub Pages 与 Supabase 仍在调用链中，**不能保证所有数据仅在中国内地处理**。涉及儿童资料，请在正式操作前确认学校、监护人的授权和数据存储及跨境处理要求。

## 1. 先看预算，建立空的私有桶

1. 核对 [Supabase 用量](https://supabase.com/dashboard) 的组织、项目、Storage 和流量。组织总量可能来自多个项目。备份数据库、两个源桶和浏览器本地档案，保留可恢复的离线副本。迁移期间暂停批量导入。
2. 先看[新用户免费试用条件](https://help.aliyun.com/zh/oss/free-quota-for-new-users)，再用自己的阿里云中国站账号开通 OSS。可用支付宝[充值](https://help.aliyun.com/zh/user-center/support/faq-about-payments)。在[OSS 控制台](https://oss.console.aliyun.com/)新建空桶，选华东 1 杭州、标准存储、本地冗余、私有、阻止公共访问。桶名不要含人名或学校资料。保持版本控制未开启，避免禁覆盖语义失效。不要设置自动删除、归档或公共读策略。签名访问需允许无 Referer。无需向浏览器开放桶的 CORS。
3. 先按量付费，设置低额费用预警并查看日账单。预警无法硬性封顶。按 0.12 元/GB/月存储、白天外网下行 0.50 元/GB 估算，1.13 GB 存储约 0.14 元/月，另有 10 GB 下行时约 5.14 元/月。第一次全量回读 1.13 GB 约 0.57 元。请求、地域、时段、优惠及实际计费以[现行价目表](https://www.aliyun.com/price/detail/oss)为准。Supabase 侧的源文件读取、函数调用和向访客传图还会占用其额度。

## 2. 站主配置服务

以下步骤需要原项目和新桶的管理权限。不要把密钥发给他人，或放入 VITE 变量、GitHub、仓库和聊天记录。

1. 用 [RAM](https://ram.console.aliyun.com/) 建立单独的程序访问用户，仅授予下面的权限。把两处 `YOUR_BUCKET` 换成空桶名。不授予删除、列桶或管理权限，不使用阿里云主账号密钥。

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["oss:GetObject", "oss:PutObject"],
      "Resource": [
        "acs:oss:*:*:YOUR_BUCKET/cms-media/*",
        "acs:oss:*:*:YOUR_BUCKET/childhood-originals/*"
      ]
    }
  ]
}
```

2. 在**原 Supabase 项目**确认已安装 [新版策展迁移](../supabase/migrations/202612120001_childhood.sql)，对照已部署的 `childhood_site_read`、`photo_media_ready` 与 `assert_media` 是否有其他定制。确认授权和备份后，在 SQL Editor 仅执行一次 [OSS 增量 SQL](../supabase/migrations/202612240001_private_oss.sql)。它给管理员读取结果增加存储模式，扩展两项完整性检查，增加私有校验记录和服务端接口。未修改旧策展内容或 Storage 策略。遇到版本不匹配请停下核对，不要重置项目或执行全量 db push。
3. 在 Supabase 的 **Edge Functions → Secrets** 中配置下列四项，值由站主直接填写。不要改 GitHub Pages 的三个公开变量。

| 名称 | 值 |
| --- | --- |
| `PHOTO_OSS_REGION` | `cn-hangzhou`，或实际的内地地域 ID |
| `PHOTO_OSS_BUCKET` | 桶名，不带域名 |
| `PHOTO_OSS_KEY_ID` | 上述 RAM 用户的 AccessKey ID |
| `PHOTO_OSS_KEY_SECRET` | 配套的 AccessKey Secret |

4. 只部署新函数 `childhood-media`。网页和命令行任选其一。不要覆盖 `archive`、更改它的 JWT 设置或修改项目的签名密钥。如果凭证曾外泄，请先在 RAM 禁用旧密钥，生成新凭证并替换上面两项密钥。

**网页部署**

1. 在原项目打开 **Edge Functions → Functions → Deploy a new function → Via Editor**。若已有同名函数，先核实其用途并备份代码。
2. 打开[网页编辑器单文件版](childhood-media.ts)，点击 Raw 复制完整源码，替换编辑器中 `index.ts` 的全部示例代码。密钥从 Secrets 自动读取，无需填入源码。
3. 将 **Function name** 填为 `childhood-media`，点击 **Deploy function**。部署成功后在这个新函数的 **Settings → Function configuration** 中关闭 **Verify JWT with legacy secret** 并点 **Save changes**。新函数会逐次验证图片访问及管理员权限。保留其他函数的现有设置。

**命令行部署**

用已登录的 Supabase CLI 在本仓库根目录执行下列命令，把 `PROJECT_REF` 换成原项目编号。

```sh
supabase functions deploy childhood-media --project-ref PROJECT_REF --no-verify-jwt
```

**核对部署**

用未登录的浏览器打开 `https://PROJECT_REF.supabase.co/functions/v1/childhood-media/health`。应返回 `{"service":"childhood-media","status":"ok"}`。这只确认函数能启动并接收匿名请求，未读取文件或验证 OSS 读写权限。

新函数的图片路由允许匿名请求，每次读取都先调用原来的 `cms_media_is_live` 校验授权及下载权。管理操作使用调用者 JWT 经 `cms_is_admin` 核验。服务端通过官方 SDK 签名，前端只收图片字节。不要给函数配置公开缓存。确认未登录访问 `/functions/v1/childhood-media/inventory` 返回 401，非管理员返回 403。

## 3. 复制并核对

核实地域和目标后，在 SQL Editor 单独运行下面的命令。首次准备后锁定该目标，以免混用校验记录。

```sql
select cms_private.prepare_oss('YOUR_BUCKET', 'cn-hangzhou');
```

刷新[照片管理](https://q2671145117-gif.github.io/Childhood/#/admin)，打开「迁移照片存储」。核对文件数、原件数、总大小和预算，确认后点「开始迁移」。浏览器只传递工作清单。每次最多两个文件，源端读取后禁止覆盖写入，回读目标逐一比对字节数和 SHA-256。支持暂停、断线后重新扫描及重试。已核验项目按源文件标识、更新时间和大小复用记录。复扫检查记录和清单，不重复下载已核验目标。

遇到不支持的路径、五种规格缺失、内容冲突或上传限制时，先保留两侧文件并排查。单个 WebP 规格上限 20 MiB，已有原件上限 64 MiB，平台请求大小、内存或超时限制可能更低。禁止靠删除文件或手改校验记录通过检查。

## 4. 先验证访问，再切换写入

1. 暂停新旧后台上传，关闭旧管理标签页，再扫描一次。确认全部核验且无异常。用一张已授权照片的公开路径，将地址中的 `/functions/v1/archive/media/` 临时改成 `/functions/v1/childhood-media/media/`，核对大小、显示和 OSS 读请求记录。旧文件可能触发回退，只看到图片不足以证明读到了 OSS。验证未授权路径为 404，私密原件无法匿名读取。
2. 确认原版 [archive 函数入口](https://github.com/q2671145117-gif/Childhood-in-Light/blob/8ade29f350420f7dd3f0a4087d66bec4ec18922a/supabase/functions/archive/index.ts)支持 `ARCHIVE_PUBLIC_BASE`。安全保存原设置或记录原先未设置的情况。把 Supabase 函数 Secret `ARCHIVE_PUBLIC_BASE` 设为 `https://PROJECT_REF.supabase.co/functions/v1/childhood-media`，不加 `/media`。**这一步会影响共享该目录的新旧两个网站。** 保持 `VITE_PUBLIC_ARCHIVE_URL` 仍指向 `/functions/v1/archive`。确认匿名目录返回的图片地址已变化，在两站和不同设备检查封面、缩略图、原幅、撤回及下载限制。若失败，恢复原 Secret 后停止切换。
3. 全部通过后，站主在 SQL Editor 单独执行下列命令，允许新版新增文件写到 OSS。任何错误都应保留现状排查。

```sql
select cms_private.activate_oss();
```

4. 刷新新版后台，先用一张无个人信息的测试图片核对上传、私密预览、授权发布、另一台设备查看、撤回原链接返回 404 和回收站恢复。检查 OSS 中新增五种文件且旧桶没有继续增长。旧后台若直连 Supabase Storage，无法预览仅存于 OSS 的新增文件，旧端上传仍占原配额。后续使用新版上传。

## 5. 回退与源文件保护

- 启用新写入前可随时停止复制。若改过 `ARCHIVE_PUBLIC_BASE`，恢复原值或原先的未设置状态。新旧副本均保留。再次开始时应核对相同目标。
- 产生 OSS 独有文件后，遇到故障应暂停写入并保留新读接口，优先恢复原目标访问。退回旧服务前需要反向复制并逐项核验所有新增文件及私密原件。只改地址会造成部分照片无法访问。
- **迁移程序不删除源文件，也不会自动降低 Supabase 已用空间。** 释放原配额是另一项需要站主明确授权的操作。先独立回读核对完整目标与离线备份，验证没有旧链接、旧后台、历史版本或其他站点依赖原文件，再制定逐项清单。不要清空桶，不要直接删除 `storage.objects` 数据行。
- [回收站永久删除](trash.md) 需要额外配置。它会清理所选照片在阿里云与原存储上的独占文件，不能用来仅释放原桶配额。

<a id="upload-recovery"></a>
## 批量上传遇到 502 时

- 窗口还在时，保留原文件和当前页面。查看最近一轮的已保存、重复、失败和未开始数量。点「继续上传」或「重试失败项」。手动暂停会等当前照片完成，下一张不会开始。
- 窗口已关时，重新选择相同的原文件。可勾选「先传一张新照片」。系统用文件内容查重，跳过已有的照片，保存第一张新草稿后暂停。重开窗口后，之前未保存的手填资料需要补填。日常上传仅生成 5 份展示用 WebP，原文件仍由站主保管。
- 选图超过 24 张时，用预览区的箭头或下拉菜单翻组。每一组写过的标题和拍摄日都会留在当前弹窗里。保存数量以底部按钮为准，正常保存会处理全部组。读取时点「取消本次读取」只会放弃这一轮新选的文件。大图预览在本机按组生成，不改变上传到 OSS 的五种规格。
- 关掉上传弹窗后，点「只看这批」核对照片，包括这批原文件匹配到的已有私密草稿。暂停、续传的结果会合在一起。返回照片库会恢复之前的搜索、日期、分类、状态和页码。这里不会显示公开照片或回收站。这个入口只在当前管理页面保留，整页重载后可重新按「私密草稿」筛选。
- 在 OSS 模式下，遇到暂时性故障会先查已确认的文件。只有确认缺少的那份才可能自动补传一次。浏览器报告离线或省流量、无法查清是否保存、账号无权访问、限流时不自动补传。不会自动发布、删除或改写已确认的对象。储存服务仍可能按实际请求和流量计费。
- 同一步持续失败时先暂停。点「复制排查信息」保存时间、失败步骤、可用的 HTTP 状态和本轮数量。时间以设备为准，复制的时间使用 UTC。浏览器不允许复制时，可在出现的文本框中手动复制。若公网照片能看，仍需单独核对后台写入。排查 `childhood-media` 的调用记录、OSS 服务状态、私有桶域名，以及 RAM 用户在对应路径的读写权限。不要把桶改为公开，不要在截图中保留令牌、密钥或签名链接。

新版前端兼容现有的 `childhood-media`。如果要进一步区分 OSS 写入和读回被拒，站主可以按第 2 节备份并更新该函数，使用[单文件版本](childhood-media.ts)。已授权的 PUT 失败时只额外返回有限的阶段标识，前端据此解释问题。发布静态网站不会更新 Supabase 函数。无需重跑迁移、改表或切换存储。

## 测试范围

维护时修改 `supabase/functions/childhood-media/` 后运行 `node scripts/edge-editor.mjs` 生成网页编辑器版本。测试会检查两个版本一致。

`node --test tests/oss.test.mjs` 离线检查越权、撤回、重试、内容冲突、原件保护与回退。开发联调用本机 Supabase、合成样本、Deno 处理器和第二个私有测试桶模拟 OSS，另行检查 SDK 签名。上线前还需用站主账号验证实际 OSS 权限、区域网络、平台限制和账单。
