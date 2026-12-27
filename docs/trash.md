# 启用回收站永久删除

[照片管理](https://q2671145117-gif.github.io/Childhood/#/admin) → 回收站 → 点开一张或勾选本页照片 → 永久删除 → 核对照片和文件数 → 勾选确认 → 永久删除。每次最多 30 张。取消或关闭核对窗口不会发起删除。

**请确认用途。** 永久删除会清除所选照片在新旧网站共用的档案、历史快照和独占文件，包括 OSS、Supabase Storage 中仍存在的对应副本及独占的私密原件。网站不能恢复。若要保留照片在阿里云展示，仅释放旧桶空间，请勿使用此功能。备份服务、离线副本和访客已经保存的文件不在清理范围内。

## 一次性配置

须在原项目完成 [OSS 切换](oss.md)，保留私有桶和原有的上传、读取权限。**安装本身不会删除任何照片。** 只部署下面新增的 SQL 和函数，不要重新迁移照片，也不要重置数据库。

1. 在 [RAM 控制台](https://ram.console.aliyun.com/) 创建独立的程序访问用户，例如 `childhood-photo-trash`。只为这个新用户添加下方自定义策略。将所有 `YOUR_BUCKET` 换成现用桶名，不带地域或域名。仅允许 HTTPS 操作，不授予列桶、写入、视频删除或管理权限。保留版本控制从未开启的状态。已开启或已暂停版本控制的桶会被拒绝。
2. 在原 [Supabase 项目](https://supabase.com/dashboard) 的 **Edge Functions → Secrets** 增加 `PHOTO_TRASH_KEY_ID` 和 `PHOTO_TRASH_KEY_SECRET`，分别填入新用户的 AccessKey ID 和 Secret。沿用原来的 `PHOTO_OSS_REGION` 和 `PHOTO_OSS_BUCKET`。不要给日常上传用户增加删除权限。任何曾在截图或聊天中展示的密钥都应及时轮换并停用旧密钥。请勿把密钥贴到代码、网页、GitHub 或聊天中。
3. 在 **SQL Editor** 新建查询，复制 [回收站增量 SQL](../supabase/migrations/202612260001_trash_records.sql) 的完整内容，运行一次。它安装独立清理记录、保护触发器和受限函数，不执行清理。不要执行 tests 下的文件。出现错误时保留错误信息并停止安装。
4. 在 **Edge Functions → Functions → Deploy a new function → Via Editor** 新建 `childhood-trash`。用[单文件源码](childhood-trash.ts)完整替换 `index.ts` 并部署。只在 **childhood-trash → Settings** 关闭 **Verify JWT with legacy secret** 并保存。此函数使用调用者的登录令牌和项目原有的 `cms_is_admin()` 逐次认证。不要修改 `archive` 或 `childhood-media`。

命令行部署可替代第 4 步，在已登录 Supabase CLI 的项目目录执行 `supabase functions deploy childhood-trash --project-ref PROJECT_REF --no-verify-jwt`，将 `PROJECT_REF` 换为原项目编号。

### 专用 RAM 策略

```json
{
  "Version": "1",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["oss:GetBucketVersioning"],
      "Resource": ["acs:oss:*:*:YOUR_BUCKET"],
      "Condition": { "Bool": { "acs:SecureTransport": ["true"] } }
    },
    {
      "Effect": "Allow",
      "Action": ["oss:GetObject", "oss:DeleteObject"],
      "Resource": [
        "acs:oss:*:*:YOUR_BUCKET/cms-media/*/display.webp",
        "acs:oss:*:*:YOUR_BUCKET/cms-media/*/medium.webp",
        "acs:oss:*:*:YOUR_BUCKET/cms-media/*/thumb.webp",
        "acs:oss:*:*:YOUR_BUCKET/cms-media/*/ambient.webp",
        "acs:oss:*:*:YOUR_BUCKET/cms-media/*/focus.webp",
        "acs:oss:*:*:YOUR_BUCKET/childhood-originals/*"
      ],
      "Condition": { "Bool": { "acs:SecureTransport": ["true"] } }
    },
    {
      "Effect": "Deny",
      "Action": ["oss:GetObject", "oss:DeleteObject"],
      "Resource": ["acs:oss:*:*:YOUR_BUCKET/cms-media/childhood-films/*"]
    }
  ]
}
```

## 怎么核对

核对后还须勾选确认并明确点击最后的「永久删除」按钮。切到后台会清除勾选。核对超过 14 分钟时需要重新打开清单。服务端仅接受绑定当前管理员、照片版本、文件清单和任务状态的短时确认。预览和执行均要求专用凭据，不能复用上传身份。

预检读取请求体最多等 4 秒，随后用 16 秒核对管理员、桶版本和数据库目标。函数优先通过同一私有桶的[双栈公网域名](https://help.aliyun.com/zh/oss/user-guide/access-oss-via-bucket-domain-name)访问 OSS。只有查询桶版本时等待响应头超过 5 秒，才会在本次请求内改用同桶的标准公网域名。数据库中的目标域名保持不变，无需开通传输加速。访问被拒、响应异常或版本状态不明时停止。日志只保留预检阶段、耗时、入口类型、状态码和限定的错误类别。

确认后按清单核对旧存储的文件版本。旧存储拒绝请求、超额或版本不明时，停止操作并保留 OSS 副本。删除 OSS 文件前读取并复核长度与 SHA-256，可能产生现有 OSS 账单中的请求与流量用量。清理可能分步完成，已经删除的部分无法回滚。函数密钥属于整个 Supabase 项目，请限制项目部署权限。

- **只读检查**。登录后台、打开回收站、勾选一张、点「永久删除」。看到缩略图、文件数和未勾选的确认框后，点「取消」。这会检查档案版本、存储目标、管理员和桶版本状态，无法证明实际 DeleteObject 权限。服务缺失时按钮保持禁用。
- **实际验证**。仅使用专门创建、无个人信息且允许丢弃的测试图。上传为私密草稿，移入回收站，先试一次恢复。再次移入后检查文件数量，确认永久删除。刷新验证测试图已消失、其他照片仍可恢复。普通上传通常有五种 WebP 文件。迁移照片若保存了独占原件，还会列入该原件。同一路径在两处的副本只计一次。
- **出现中断**。批量按核对顺序逐张处理。已完成的不会回滚，遇到失败会停止后续请求。刷新核对结果。已开始清理的照片可能已有部分文件被删除，此时会暂时阻止恢复和重复提交。待上次请求开始满四分钟后，重新勾选并确认以继续。若仍失败，检查 RAM 权限、存储版本状态和服务部署。不要手动删除任务或修改 `storage.objects`。
- **文件边界**。后台不接受浏览器指定的文件路径。只有确属回收站、版本一致、未公开且归属明确的照片可清理。未选中照片或其他导入仍需要的原件会保留。单独预览不会建立删除任务。任务执行中禁用恢复，确认所选文件的清理结果后才移除档案及新版封面中的对应引用。其他档案和旧版策展设置保留。

维护时运行 `node scripts/edge-editor.mjs` 更新单文件版本，运行 `npm test` 检查网页和模拟服务。数据库回归文件 `tests/trash.sql` 仅用于安装了旧 CMS、两次新版迁移和本次增量的隔离空白测试库。
