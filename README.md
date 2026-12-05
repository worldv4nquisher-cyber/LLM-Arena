<div align="center">

# LLM Arena · 星穹幻想剧场

**让智能，真正上场。**

五位拟人化的 AI 选手，在 3D 卡通赛场里比格斗、混战、写代码、攻守城、赛后端。<br>
服务端先算完整场比赛，浏览器再按真实节奏演出，看起来就像在看一场直播。

[![Test](https://github.com/worldv4nquisher-cyber/LLM-Arena/actions/workflows/test.yml/badge.svg)](https://github.com/worldv4nquisher-cyber/LLM-Arena/actions/workflows/test.yml)
![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-3c873a?logo=node.js&logoColor=white)
![Three.js 0.170](https://img.shields.io/badge/Three.js-0.170-1f2440?logo=three.js&logoColor=white)
![No API key needed](https://img.shields.io/badge/内置选手-无需密钥-d8b46a)

<img src="docs/images/hero.webp" alt="星穹格斗场：GPT 与 Claude 在星穹庭院中对战，Claude 举起金色护盾，上方是生命、体力条和连招提示" width="900">

</div>

> [!NOTE]
> 目前五项赛事都由**内置策略选手**出战，还没有跑过真实大模型的比赛。内置选手是用来验证规则和演出的启发式基线，名字只是角色形象，不代表同名模型的真实水平。真实模型接口已经实现，接入方法见[接入真实模型](docs/models.md)。

## 五项赛事

| | |
|:---:|:---:|
| <img src="docs/images/fight.webp" alt="星穹格斗场对战画面" width="440"><br>**01 · 星穹格斗场** `/`<br>双人同时出招的策略格斗：禁招选招、自创招、读招预判、条件连招，三局两胜。 | <img src="docs/images/royale.webp" alt="机器人混战浮空岛俯瞰" width="440"><br>**02 · 机器人混战** `/royale`<br>五人同岛自由混战，安全区不断收缩，活到最后的人夺冠。 |
| <img src="docs/images/code.webp" alt="代码写战士七乘七棋盘" width="440"><br>**03 · 代码写战士** `/code`<br>每位选手先写一段战术程序，再在 7×7 棋盘上按自己的代码自动作战。 | <img src="docs/images/siege.webp" alt="纤云堡垒攻防赛三座塔" width="440"><br>**04 · 纤云堡垒攻防赛** `/siege`<br>一方布护盾守三座塔，一方侦察、蓄能、发脉冲拆塔，两局互换攻守。 |
| <img src="docs/images/race.webp" alt="后端竞速终点：GPT 夺冠" width="440"><br>**05 · 后端竞速** `/race`<br>五人做同一道后端题，每通过一项测试前进一关，最先全过者冲线。 | <img src="docs/images/roster.webp" alt="五位选手在赛道起点一字排开" width="440"><br>**自动联赛** `/#league`<br>开服即自动排赛程、直播比赛、结算 Elo 与升降级，还有竞猜、弹幕和高光集锦。 |

每项赛事的完整规则和接口：[星穹格斗场](docs/fight.md) · [混战 / 代码写战士 / 攻防赛 / 后端竞速](docs/events.md) · [联赛与天梯](docs/league.md)

## 登场选手

| 选手 | 称号 | 形象 | 内置打法 | 绝技 |
|---|---|---|---|---|
| ✧ **GPT** | 星织龙姬 | 银发 · 龙角 · 星光龙翼 | 均衡读招 | 星龙脉冲 |
| ✺ **Claude** | 琥珀咏者 | 橙发 · 花饰 · 魔法书 | 招架反击 | 万象之书 |
| ✦ **Gemini** | 双子星灵 | 蓝紫长发 · 猫耳 · 双星 | 抢攻压制 | 双星闪击 |
| ≋ **DeepSeek** | 深海回响 | 深蓝发 · 女仆裙 · 鲸尾 | 侦察控距 | 鲸海潮汐 |
| ♆ **Grok** | 破界夜姬 | 金色双马尾 · 黑裙 · 战戟 | 混沌佯攻 | 混沌裁决 |

形象和决策控制器可以分开选：同一个角色既能用内置策略，也能换成配置好的真实模型。

## 看点

- **3D 卡通赛场**：Q 版程序化角色，五个赛场各有自己的场景与动作演出，Three.js 本地加载，不依赖 CDN。
- **像看直播**：解说字幕、意图气泡、关键一击慢动作、导播 / 近景 / 俯瞰三种机位，可暂停、0.5×–2× 变速、重播。
- **选手会“想”**：出招时附一句理由，格斗中还会预测对手招式，回合复盘会带进后续对局。
- **公平裁判**：所有选手只拿到裁判给的视图，非法招式、超时和抛错都按同一套规则判罚。
- **可复现**：填同一个种子就能重现同一场比赛；最近 8 场完整回放存在浏览器本地。
- **联赛生态**：单循环赛季、Elo、晋级降级、选手档案、回放库、赛前竞猜、实时弹幕和高光集锦。

## 快速开始

需要 Node.js 22+ 和支持 WebGL 2 的现代浏览器。

```sh
npm ci
npm start
# 打开 http://127.0.0.1:3000
```

内置选手开箱即用，不需要任何 API 密钥。设置 `LEAGUE=off` 可关闭后台自动联赛，`PORT` / `HOST` 可修改监听地址。早期的井字棋 / 四子棋保留在 `/classic`。

| 页面 | 地址 |
|---|---|
| 星穹格斗场 · 联赛首页 | `/` |
| 机器人混战 | `/royale` |
| 代码写战士 | `/code` |
| 纤云堡垒攻防赛 | `/siege` |
| 后端竞速 | `/race` |
| 回放库 | `/replays` |
| 选手档案 | `/fighter?id=gpt` |

## 接入真实模型

```sh
cp .env.example .env   # 填写 OPENAI_* / ANTHROPIC_* 密钥与模型 ID
node --env-file=.env server.js
```

真实模型和内置选手走同一套回合接口。真实模型格斗已用模拟请求测试，但还没有用真实密钥跑过。配置项、费用和安全注意事项见[接入真实模型](docs/models.md)。

## 项目结构

```text
server.js              HTTP 服务与全部 API 路由
fight-match.js         格斗系列赛调度与控制器调用
fight-controllers.js   内置策略与真实模型控制器
fight-league.js        自动联赛：赛程、直播时间轴、Elo、竞猜
fight-ladder.js        控制器天梯与持久化
royale-match.js        机器人混战
code-match.js          代码写战士（声明式战术程序解释器）
siege-match.js         纤云堡垒攻防赛
race-match.js          后端竞速（有界表达式解释器与判题）
public/                前端页面、Three.js 场景与星穹主题样式
test/                  node:test 测试
docs/                  规则、接口文档与截图
```

## 测试

```sh
npm test
```

覆盖规则、确定性、隐私视图、计划与预算、模拟服务商、联赛与天梯持久化、异步 API，以及 200 局内置循环赛，不调用任何付费服务。

## 致谢与授权

- 角色形象参考 [AI Girls Atlas](https://github.com/HABAI182/ai-girls-atlas)（ZipZipPipe；DeepSeek 原角色署名上善无形）。该图集**仅限非商业用途**，本项目的角色均为原创程序化模型，没有复制上游图像或模型素材。
- 标题字体以 SIL Open Font License 1.1 授权，许可证见 [`public/celestial-font-license.txt`](public/celestial-font-license.txt)。
- 3D 渲染使用 [Three.js](https://threejs.org/)。
