# Donor Inbox — 所有捐赠者网站的内部管理系统

一个只给内部团队用的后台：把各个捐赠者网站（Common Thread Donors、Good Beginnings Club、
Kindred Beginnings、Sterling Donors、Future Family Donors）收到的申请、消息、推荐集中到一个地方处理。

- **不对外公开**：没有任何公开页面，所有页面都要登录，搜索引擎不收录。
- **各网站不用改代码**：每个网站还是用自己的 Supabase 数据库。Inbox 用各站的 Supabase 地址 + secret key
  直接读写，在这里回复、改状态、写备注，会直接写回那个网站的数据库，捐赠者在那个网站的 portal 里能看到。
- 从这里发出的邮件用**对应网站的名字、发件地址和颜色**，捐赠者看到的就是那个网站发的。

技术栈与原网站相同：Next.js 15 + TypeScript + Tailwind v4 + Supabase + Resend。

---

## 页面

| 地址                                 | 内容                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| `/admin`                             | **所有网站汇总**：等待回复的人、最新申请、最新捐赠者消息、每个网站的数字      |
| `/admin/s/<网站>`                    | 某个网站的申请列表（筛选、流程看板、导出 CSV）                                |
| `/admin/s/<网站>/applications/<id>`  | 申请详情：消息往来、发消息/附件、下一步/拒绝/筛查、备注、时间线、照片、文件   |
| `/admin/s/<网站>/referrals`          | 某个网站的推荐人                                                              |
| `/admin/sites`                       | 每个网站的连接状态，缺哪个设置一目了然                                        |
| `/admin/team`                        | 团队账号与权限（Owner / Admin / Coordinator / Viewer）                        |

网站代号（`<网站>`）：`commonthread`、`goodbeginnings`、`kindred`、`sterling`、`futurefamily`
（在 `config/sites.ts` 里，可增删）。

---

## 部署步骤（Vercel）

1. 在 Vercel 新建项目，导入 `donor-inbox` 仓库。
2. 在 Settings → Environment Variables 填入下面的变量（模板见 `.env.example`），然后 Deploy。
3. 打开 `/admin/sites`，确认每个网站都是绿色。

### ① Inbox 自己的登录账号

团队成员登录用的 Supabase 项目：

```
NEXT_PUBLIC_SITE_URL=https://inbox.你的域名.com
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
RESEND_API_KEY=...        # 发登录链接、团队邀请
EMAIL_FROM=...
```

**推荐**：新建一个专用的 Supabase 项目，在 SQL Editor 里粘贴并运行 `supabase/setup.sql`
（一次建好所有表，可重复运行），再在 Authentication → Users → Add user 建自己的账号
（勾 Auto Confirm），然后把自己设成 owner。
（也可以直接用 Common Thread Donors 的 Supabase 项目，那边已有的管理员能直接登录。）

```sql
update public.profiles set role = 'owner'
where id = (select id from auth.users where email = 'you@example.com');
```

Supabase → Authentication → URL Configuration 里把 Inbox 的网址加进 Redirect URLs。

### ② 连接每个网站

每个网站一组变量（`<KEY>` 是大写代号，如 `STERLING`）：

```
SITE_<KEY>_SUPABASE_URL=https://xxxx.supabase.co     # 该网站 Supabase 的 Project URL
SITE_<KEY>_SERVICE_ROLE_KEY=sb_secret_...            # 该网站 Supabase 的 secret / service_role key
SITE_<KEY>_EMAIL_FROM=hello@sterlingdonors.com       # 该网站在 Resend 验证过的发件地址
SITE_<KEY>_RESEND_API_KEY=re_...                     # 可选，不填就用 RESEND_API_KEY
SITE_<KEY>_REPLY_TO=info@sterlingdonors.com          # 可选，捐赠者回邮件发到哪里
```

这些值和各网站在 Vercel 里的 `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` /
`EMAIL_FROM` 是同一套，直接复制过来即可。没填的网站在 Inbox 里显示"未连接"，不影响其他网站。

> secret key 能读写该网站的全部数据，只放在 Vercel 环境变量里，不要发到聊天或提交进代码。

---

## 账号与操作记录

- 在 Inbox 里做的每个操作都会写进**对应网站**的 `audit_log`，并记下操作人的邮箱（`meta.by`）。
- 如果操作人在那个网站的 Supabase 里也有同邮箱的账号，消息/备注的作者会直接关联到那个账号；
  没有的话作者字段留空，页面上从操作记录里显示操作人邮箱。
- 权限：Admin 可导出、删除、管理团队；Coordinator 可处理申请和发消息；Viewer 只读。
  权限对所有网站统一生效。

## 不在 Inbox 里的东西

- 各网站自己的定时任务（提醒邮件、每日汇总）、新申请通知邮件，仍由各网站自己发送，不变。
- 网站的 "Contact" 联系表单目前只发邮件、不存数据库，所以 Inbox 里看不到；
  需要的话可以以后让各网站把联系表单也存进数据库。

---

## 本地开发

```bash
pnpm install
cp .env.example .env.local   # 填入上面的值
pnpm dev                     # http://localhost:3000 → /admin
```

| 命令                                     | 作用                     |
| ---------------------------------------- | ------------------------ |
| `pnpm dev` / `pnpm build` / `pnpm start` | 开发 / 构建 / 生产启动   |
| `pnpm lint` / `pnpm typecheck`           | ESLint / TypeScript 检查 |
| `pnpm test`                              | 单元测试（无需数据库）   |

代码结构：

- `config/sites.ts` — 网站列表（名字、域名、颜色）和环境变量规则
- `lib/sites.ts` — 按网站取数据库连接（`siteDb`）、跨站查询（`forEachSite`）
- `lib/email.ts` — `sendEmailResult({ site })` 以某个网站的身份发邮件
- `app/admin/(protected)/page.tsx` — 所有网站汇总页
- `app/admin/(protected)/s/[site]/…` 与 `app/api/admin/s/[site]/…` — 按网站的页面和接口
