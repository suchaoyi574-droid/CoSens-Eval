# 用同一模型复跑 A/B

在包含 `verify.mjs` 的目录执行。使用 Node.js 20 或更高版本，无需安装依赖。

## 离线检查

```sh
node ab/run.mjs --rounds 2
node --test ab/test-run.mjs
```

第一条命令只打印计划和四份提示词的 SHA-256，不读密钥、不联网、不写结果。第二条用内存中的模拟提示、接口和文件测试运行器，不产生模型成绩。

## 自选实跑

将示例地址替换为你信任的完整 Chat Completions 端点，填入固定模型版本。接口需要鉴权时，通过当前进程的环境变量 `AB_API_KEY` 提供 Bearer 密钥，勿放进命令、URL 或文件。无鉴权的本地服务请先确保该变量未设置。

只有加上 `--run` 才会发送提示词、订单数据和 B 组的 Recipe。每轮发出四次请求，可能计费。下例共八次。

```sh
node ab/run.mjs --run --url https://example.invalid/v1/chat/completions --model MODEL_ID --rounds 2
node verify.mjs --ab .local/ab-01.json
node verify.mjs --ab .local/ab-02.json
```

- 允许 HTTPS 或本机 HTTP 服务（`localhost`、`127.0.0.1`、`[::1]`），不跟随重定向。每次独立发送一条用户消息，温度为 0。支持种子的服务可加 `--seed 42`，所有请求共用该值。固定参数仍可能产生不同输出。
- 默认从第 1 轮跑 1 轮，已有结果不会覆盖。用 `--start 3` 从第 3 轮开始。单次请求超时 180 秒，失败不自动重试。接口错误、缺失响应模型标识或同轮标识不一致时停止，本轮不保存，已完成的轮次保留。
- `.local/ab-01.json` 等文件记录请求参数、接口来源、顺序、时间、响应模型、提示哈希和答案。模型正文必须是 JSON 对象。无法解析或类型不符时 `answers` 记为 `null`，保留 `raw` 供检查，按零分处理。含密钥回显的正文整段隐藏。评分前请保持输入和 Recipe 不变。

## 结果口径

`full` 明示全部计算规则，`brief` 只简述任务。各自比较 A（无 Recipe）与 B（有 Recipe），构成 2×2 归因：`briefB − briefA` 衡量省略规则时 Recipe 携带业务口径的端到端增益，`briefB − fullA` 对比学到的方法与人工完整规范，`fullB − fullA` 衡量规则已给全时方法步骤的附加增益。奇数轮依次请求 `fullA → fullB → briefA → briefB`，偶数轮完全倒序。

每组把 N01 至 N08 八个独立订单批次放在同一个上下文中，一次返回八个批次的答案。每轮四次模型调用，两个条件各有一对 A/B。批次得分反映同一次回答中的不同输入，不能当作八次独立模型试验。重复轮使用相同输入，报告时应区分轮数、调用数和批次数。
