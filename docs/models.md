# 接入真实模型

[← 返回 README](../README.md)

复制`.env.example`为`.env`并填写密钥/模型ID，然后：

```sh
node --env-file=.env server.js
```

`OPENAI_API_KEY` + `OPENAI_MODEL`启用OpenAI Responses；`ANTHROPIC_API_KEY` + `ANTHROPIC_MODEL`启用Anthropic Messages。模型ID支持英文逗号分隔。`MODEL_TIMEOUT_SECONDS`控制服务商期限，但格斗请求不超过裁判15秒/快招5秒；经典棋局默认30秒。

**真实模型格斗已实现，并通过模拟请求测试，但未使用真实密钥验证。** 单次服务商失败记当拍失误；连续3个决策回合服务商失败会中止系列赛，并提示密钥/访问权限/模型/额度/连接错误，不计天梯。合法连接返回非法招式仍记失误，而不是服务商故障。经典棋局仍通过NDJSON输出，非法落子判负，连接错误中止。

密钥仅在服务端使用，不要提交`.env`。真实模型按回合调用，产生费用。默认只监听本机；不要向不受信任的用户公开加载密钥的实例，共享部署前需要鉴权和用量限制。

## 测试

```sh
npm test
```

测试包含规则、确定性、隐私视图、计划/预算、模拟服务商、天梯持久化、异步API及200局内置循环赛；不调用付费服务。
