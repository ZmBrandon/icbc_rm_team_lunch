# 🔔 Lunch Buzz — 团队午餐抢答游戏

手机扫码进入的抢答 trivia 小游戏（Next.js + Supabase，部署在 Vercel 免费版）。

- 产品需求：[docs/PRD.md](docs/PRD.md)
- 架构设计：[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

| 页面 | 用途 |
|---|---|
| `/submit` | 同事投稿题目（周二、周三发到群里） |
| `/play` | 玩家扫码进入、输入名字、抢答 |
| `/host` | 大屏：二维码、题目、倒计时、排行榜、颁奖台（需要口令） |
| `/admin` | 题库管理、设置、投稿链接二维码（需要口令） |

---

## 一、部署（第一次，约 15 分钟）

### 1. 建 Supabase 数据库（免费）
1. 打开 <https://supabase.com> → 用 GitHub 登录 → **New project**。名字随意，Region 选 **Canada (Central)**，记下数据库密码。
2. 左侧 **SQL Editor** → New query → 把 `supabase/schema.sql` 全部内容粘进去 → **Run**。
3. 再新建一个 query → 粘贴 `supabase/seed.sql` → **Run**（30 道种子题）。
4. 拿到 3 个值，后面填到 Vercel：
   - **DATABASE_URL**：右上角 **Connect** → **Transaction pooler** 那一栏的连接串（端口 6543），把 `[YOUR-PASSWORD]` 换成你的数据库密码。
   - **NEXT_PUBLIC_SUPABASE_URL** 和 **NEXT_PUBLIC_SUPABASE_ANON_KEY**：Project Settings → API（Project URL 和 `anon` `public` key）。

> `schema.sql` 会自动把 `game_signals` 表加入 Realtime，并只允许浏览器读这一张表（里面没有任何答案）。

### 2. 部署到 Vercel（免费）
1. 用 Sourcetree 把代码推到 GitHub（`icbc_rm_team_lunch`）。
2. 打开 <https://vercel.com> → 用 GitHub 登录 → **Add New… → Project** → 选 `icbc_rm_team_lunch` → Import。
3. 在 **Environment Variables** 填 4 个变量（参考 `.env.example`）：
   `DATABASE_URL`、`ADMIN_PASSCODE`（你自己定的主持口令）、`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. **Deploy**。完成后会得到 `https://xxxx.vercel.app`。

### 3. 发投稿链接
打开 `https://xxxx.vercel.app/admin` → 输入口令 → 页面上有 **投稿链接 + 二维码**，点 Copy link 发到群里。

---

## 二、周四怎么玩

1. 笔记本接大屏，打开 `/host`，输入口令。点 🔊 打开声音。
2. 填题数（默认 20）→ **Create game**。大屏出现二维码。
3. 大家扫码 → 输入名字 → 头像出现在大屏上。
4. 点 **Start game**。每题：读题 3 秒 → 红色 BUZZ 按钮亮 15 秒 → 抢到的人 10 秒内选答案。
   - 答对 +100；答错 −50，并且本题被锁，其他人可以接着抢。
   - **出题人不能抢自己的题**（同一部手机投稿自动识别；或者名字一致）。
5. 揭晓答案 + 解释后，按 **Next**（或键盘 → / 空格）。按 **S** 跳过当前题。
6. 每 5 题出一次排行榜；最后是颁奖台 + 小奖项（⚡最快手、🦸最敢抢、🔥连对、✍️出题王）。
7. 有争议可以在右侧分数旁点 ±50 手动调整。

**小贴士**
- 出题人换了手机或名字写法不同：在 `/admin` 编辑那道题的 “Author name”，改成他游戏里用的名字。
- 投稿截止：`/admin` 取消勾选 **Submissions open**。
- 计分、时间、多少题出一次排行榜，都能在 `/admin` 改。
- 周三用公司 Wi‑Fi 和手机流量各试一次，确认 `vercel.app` 和 `supabase.co` 没被屏蔽。

---

## 三、本地开发

需要 Node 20+ 和一个 Postgres（本地或 Supabase 都行）。

```bash
npm install
cp .env.example .env.local      # 填 DATABASE_URL 和 ADMIN_PASSCODE；Supabase 两个变量可不填（会改用轮询）
psql "$DATABASE_URL" -f supabase/schema.sql -f supabase/seed.sql
npm run dev                      # http://localhost:3000
```

测试：

```bash
npm test                                                   # 纯逻辑单元测试
TEST_DATABASE_URL=postgres://...空的测试库... npm test       # 加上数据库集成测试（会清空该库！）
```

改种子题：编辑 `supabase/seed-questions.json`，然后 `npm run db:seed` 重新生成 `supabase/seed.sql`。
标了 `"verify": true` 的 ICBC 题请核实一下事实。
