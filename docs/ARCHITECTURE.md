# Lunch Buzz — 架构设计

> **v0.2 更新（Dec 1）**：玩法改为全员作答。状态机简化为 `lobby → question → reveal → (leaderboard) → … → finished`；新增 `answers` 表（每人每题一行，可覆盖），倒计时到期或主持人点 Reveal 时在一个事务里统一计分；`events` 表和抢答相关字段已删除（`schema.sql` 带升级语句）。下文抢答时序图仅作历史参考。

> 配合 [PRD.md](./PRD.md) 阅读。图用 Mermaid 写，GitHub / VS Code（装 Mermaid 插件）可直接渲染。

## 1. 关键技术决策

| 决策 | 选择 | 理由 |
|---|---|---|
| 前端框架 | **Next.js 15（App Router）+ TypeScript + Tailwind CSS** | 你指定；页面和 API 写在一个项目里 |
| 部署 | **Vercel Hobby（免费）** | 推 GitHub 自动部署，自带 HTTPS 域名，方便生成二维码 |
| 实时同步 + 数据库 | **Supabase Free（Postgres + Realtime）** | Vercel 的 Serverless 函数不能长时间保持 WebSocket 连接，抢答需要一个实时通道；Supabase 同时解决"实时推送"和"存题库"两件事，免费额度（200 并发连接）对 15 人绰绰有余 |
| 抢答裁决 | **Postgres 事务 + 行锁（`SELECT … FOR UPDATE`）** | 每次抢答都先锁住这局游戏的那一行再判断，天然只有一个人成功；集成测试里两人同时抢，只有一个成功 |
| 服务器连数据库 | **`postgres` 驱动直连（Supabase Transaction pooler）** | 逻辑都写在 TypeScript 里，好测试；本地用任何 Postgres 都能跑 |
| 动画 | canvas-confetti（彩带）+ Framer Motion（过场）+ 内置 emoji/SVG 动画贴纸 | 不依赖外部 GIF 服务；投稿可附 GIF 链接；GIPHY 作为可选扩展 |
| 二维码 | `qrcode.react` 在大屏页面实时生成 | 链接变了也不用重新做图 |

**备选方案（未采用）**：Pusher / Ably 只提供实时消息，题库还得另找数据库，多一个服务；自己起 Socket.io 服务器则 Vercel 上跑不了，需要另找主机。

## 2. 系统总览

```mermaid
flowchart TB
  subgraph Devices["设备"]
    Host["💻 大屏 Host<br/>/host"]
    P1["📱 玩家手机<br/>/play"]
    C1["📱 投稿者<br/>/submit"]
    Admin["💻 后台<br/>/admin"]
  end

  subgraph Vercel["Vercel（免费）"]
    Pages["Next.js 页面<br/>(React 客户端组件)"]
    API["API Routes<br/>/api/*<br/>持有 service_role key"]
  end

  subgraph Supabase["Supabase（免费）"]
    DB[("Postgres<br/>questions / games / players ...")]
    RT["Realtime<br/>(只推送 game_signals 变化)"]
  end

  Host & P1 & C1 & Admin -->|HTTPS| Pages
  Pages -->|写操作 fetch| API
  API -->|DATABASE_URL 直连<br/>事务 + 行锁| DB
  DB -->|触发器更新 game_signals| RT
  RT -->|WebSocket “有变化”| Host & P1
  Host & P1 -->|收到后 GET /api/state<br/>(另有 1 秒轮询兜底)| API
```

**原则**
- **所有读写都经过 Next.js API Route**，服务器用 `DATABASE_URL` 直连数据库。浏览器的 Supabase `anon` key 只能读 `game_signals`（一张只有版本号的表）。
- 浏览器收到 “有变化” 的推送后调用 `GET /api/state` 拿最新状态；`/api/state` 只在揭晓阶段才返回正确答案。
- 没配 Supabase Realtime 也能玩：手机每秒轮询一次 `/api/state`（15 人完全没问题）。

## 3. 数据模型

```mermaid
erDiagram
  questions ||--o{ game_questions : "被选入"
  games ||--o{ game_questions : "包含"
  games ||--o{ players : "有"
  games ||--|| game_signals : "触发器维护"
  games ||--o{ events : "记录"

  questions {
    uuid id PK
    text category
    text prompt
    text correct_answer
    text[] wrong_answers "3 个"
    text explanation
    text media_url "可选 GIF/图片"
    text author_name
    text author_device_id "投稿时本机生成"
    text status "pending/approved/rejected"
    bool is_seed
  }
  games {
    uuid id PK
    text code "4 位房间码"
    text status "lobby/playing/finished"
    int round "当前第几题"
    text phase "reading/open/answering/reveal/leaderboard"
    timestamptz deadline_at "当前阶段截止时间"
    uuid buzzed_player_id
    uuid[] locked_player_ids "本题已答错的人"
    jsonb last_result "上一次作答结果(动画用)"
    jsonb settings "本局计分/计时快照"
  }
  game_questions {
    uuid game_id FK
    int idx
    uuid question_id FK
    text prompt "题目快照"
    text[] options "打乱后的选项"
    int correct_option "打乱后的正确位置"
    text author_name
    text author_device_id
  }
  players {
    uuid id PK
    uuid game_id FK
    text name
    text avatar "emoji"
    int score
    int correct_count
    int buzz_count
    text device_id
    text token_hash "玩家令牌(只存哈希)"
  }
  game_signals {
    uuid game_id PK
    bigint version
  }
  events {
    bigint id PK
    uuid game_id
    int round
    uuid player_id
    text type "buzz/correct/wrong/timeout"
    int ms_after_open
  }
```

**行级安全（RLS）**
| 表 | anon（浏览器） | service_role（API） |
|---|---|---|
| game_signals | SELECT | 全部 |
| 其他所有表 | ❌ | 全部（服务器以数据库 owner 身份连接） |

## 4. 游戏状态机

```mermaid
stateDiagram-v2
  [*] --> lobby: Host 创建房间
  lobby --> reading: Host 点 Start
  reading --> open: deadline 到 (3s)
  open --> answering: 有人抢到（行锁裁决）
  open --> reveal: deadline 到 (15s) 无人抢
  answering --> reveal: 答对
  answering --> open: 答错/10s 超时，且还有人可抢、时间未用完
  answering --> reveal: 答错且没人可抢 / 抢答时间已用完
  reveal --> leaderboard: 每 5 题
  reveal --> reading: Host 点 Next
  leaderboard --> reading: Host 点 Next
  reveal --> finished: 最后一题后 Host 点 Finish
  finished --> [*]
```

**计时谁说了算？**
- 每个阶段写一个 `deadline_at`（服务器时间）。所有屏幕根据它显示倒计时（加入时校准一次本机与服务器的时差）。
- **“懒推进”**：任何人调用 `/api/state`、抢答或作答时，服务器先检查 `deadline_at` 是否已过，过了就在事务里推进到下一阶段。每台设备在倒计时结束时都会请求一次，所以不依赖某一台机器；手机也不能提前结束阶段。
- 抢答"重新开放"时，剩余抢答时间 = 原 open 截止时间 − 已用时间（作答阶段暂停抢答计时）。

## 5. 核心时序：抢答

```mermaid
sequenceDiagram
  autonumber
  participant A as 📱 Alice
  participant B as 📱 Bob
  participant API as Next.js API
  participant DB as Supabase Postgres
  participant RT as Realtime
  participant H as 💻 大屏

  Note over A,H: phase = open（BUZZ 按钮亮起）
  A->>API: POST /api/game/buzz {round}
  B->>API: POST /api/game/buzz {round}
  API->>DB: BEGIN; SELECT games FOR UPDATE（Alice 先拿到锁）
  Note right of DB: phase='open'? round 对? 没被锁? 不是出题人?<br/>→ phase='answering', buzzed=alice
  DB-->>API: COMMIT ✅
  API->>DB: BEGIN; SELECT games FOR UPDATE（Bob 等锁后拿到）
  DB-->>API: phase 已是 answering → too_slow ❌
  API-->>A: {ok: true}
  API-->>B: {ok: false, reason: "too_slow"}
  DB-->>RT: game_signals 版本 +1
  RT-->>A: 显示 4 个选项（10s）
  RT-->>B: "Alice buzzed!"
  RT-->>H: 🔔 Alice buzzed! + 音效
  A->>API: POST /api/game/answer {option: 2}
  API->>DB: 事务：对比 game_questions.correct_option
  Note right of DB: 对比 game_questions.correct_option<br/>更新分数，写 events<br/>phase → reveal（对）或 open（错）
  DB-->>RT: games + players 变更
  RT-->>H: 🎉 彩带 / ❌ 动画
```

## 6. 出题人锁定

```mermaid
flowchart LR
  S["投稿 /submit<br/>保存 author_name + author_device_id"] --> M{"开始一道题时<br/>匹配出题人"}
  J["加入 /play<br/>保存 name + device_id"] --> M
  M -->|device_id 相同| L["该玩家是本题出题人"]
  M -->|名字归一化后相同<br/>(去空格、忽略大小写)| L
  M -->|都不匹配| N["无人锁定"]
  L --> X["该玩家手机: 🤐 This is your question<br/>服务器抢答时也会拒绝"]
```

- `device_id`：浏览器首次打开任何页面时生成并存在 `localStorage`，同一部手机投稿和玩游戏会自动识别。
- 后台 `/admin` 可以手动把某道题的出题人绑定到某个玩家，处理"换了手机/名字写法不同"的情况。

## 7. 页面与 API

| 路由 | 谁用 | 说明 |
|---|---|---|
| `/` | 所有人 | 落地页：Join game / Submit a question |
| `/submit` | 同事 | 投稿表单 + 我的投稿列表 |
| `/admin` | Brandon | 口令登录；审题、编辑、选题、手动调分、关闭投稿 |
| `/host` | 大屏 | 创建房间、二维码、大厅、题目、排行榜、颁奖台 |
| `/play` | 玩家 | 输入名字 → 大厅 → BUZZ 按钮/选项 → 我的成绩 |

| API | 说明 |
|---|---|
| `GET /api/state` | 当前状态（带玩家令牌时返回 `me`）；顺便推进过期阶段 |
| `POST /api/questions`，`GET ?device=` | 投稿（zod 校验，每台设备最多 15 题）/ 我的投稿 |
| `PUT/DELETE /api/questions/[id]` | 改/删自己的投稿（按设备 id 校验） |
| `GET /api/admin/questions`，`PATCH/DELETE /api/admin/questions/[id]` | 后台题库管理（口令 cookie） |
| `GET/PATCH /api/admin/settings` | 设置（投稿开关、题数、计分、计时） |
| `POST /api/game/join` | 玩家加入，返回 `playerId` + `token` |
| `POST /api/game/buzz` / `answer` | 抢答 / 作答 |
| `POST /api/host` | `create` / `next` / `skip` / `end` / `adjust` / `kick`（口令 cookie） |

## 8. 目录结构（计划）

```
team-lunch-trivia/
├─ docs/                  PRD.md, ARCHITECTURE.md
├─ supabase/
│  ├─ schema.sql          表 + RLS + Realtime 触发器
│  ├─ seed-questions.json 30 道种子题（源文件）
│  └─ seed.sql            由 scripts/make-seed.mjs 生成
├─ src/
│  ├─ app/
│  │  ├─ page.tsx         落地页
│  │  ├─ submit/  admin/  host/  play/
│  │  └─ api/             state, questions, game/{join,buzz,answer}, host, admin/...
│  ├─ components/         Options, CountdownBar, Leaderboard, Podium, Sticker(动画贴纸) ...
│  └─ lib/                game.ts(状态机/计分) logic.ts(纯函数) db.ts auth.ts client/(轮询+Realtime、音效、彩带)
├─ tests/                 logic.test.ts、game.test.ts(数据库集成测试)
└─ .env.example           DATABASE_URL, ADMIN_PASSCODE, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
```

## 9. 部署步骤（一次性，约 15 分钟）

详见 [README.md](../README.md)：Supabase 建库并运行 `schema.sql` + `seed.sql` → Vercel 导入仓库并填 4 个环境变量 → 在 `/admin` 复制投稿链接发群。

## 10. 测试计划

| 层面 | 方法 |
|---|---|
| 计分/状态机逻辑 | 纯函数单元测试（Vitest） ✅ |
| 抢答并发、出题人锁定、超时 | 真实 Postgres 集成测试（`tests/game.test.ts`） ✅ |
| 端到端 | Playwright 开 1 个大屏 + 3 个手机视口跑完一整局 ✅ |
| 现场彩排 | 周三用公司 Wi‑Fi + 4G 各测一次 |
