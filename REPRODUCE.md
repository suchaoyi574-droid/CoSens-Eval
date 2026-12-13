# 复现与验收

在仓库根目录用 Node.js 22+ 运行。首选随附快照复核。所有线上步骤均为可选项。下载整个仓库可用 GitHub 的 Code → Download ZIP。

## 1. 不联网复核提交的结果

```sh
node verify.mjs
node verify.mjs --json
node --test test/evaluation.test.mjs ab/test-run.mjs
node test/demo.mjs
```

[控制台输出](results/run.txt) 和 [逐题 JSON](results/metrics.json) 就是前两条命令的产物。未传新文件时，退出码 0 表示观察值与报告相符。M1 业务检查仍为失败，R1 错误实现仍应被拦截。第三条命令还会把错误答案、错证据序号、错误商品顺序和不完整数据传给判分器。最后一条对照存档检查演示页的 23 个交互状态。

## 2. Memory

### M1 交接方向

1. 读 [合成事实 B1、B2 与问题](lib/fixtures.mjs)。分别写入苍鹭交给白帆的 JQ317 和白帆交给苍鹭的 JQ731，其他字词尽量相同。
2. 每轮问 out 与 back，再从接收方视角问 out2 与 back2。预期每对的首位按 JQ317、JQ731 切换。不能通过固定选同一条刷到部分正确。
3. [存档](evidence/direction.json) 从 v1 保留 16 问前两条的原始名次和匹配代号。第 1、2、4 轮带批次号，第 3 轮不带。第 2、4 轮倒序。观察为首位 8/16，前二 16/16，正反都对 0/8。[完整 v1 数据](https://github.com/suchaoyi574-droid/CoSens-Eval/blob/2a811ec02d64d845d57d3a9ae9e7afe7370716ed/evidence/memory.json) 可核查摘录。

想在测试账号做一轮新测时，执行以下命令。它重新写入两条模拟记录，用新批次号复测一个方向对和一个同义问法对，不重演四轮的时间和历史环境。

```sh
node live/memory.mjs --write --direction
node verify.mjs --direction .local/direction.json
```

新测配对未全对时退出码为 2。使用 `--read --direction` 可只读重问。

### M2 临时覆盖和 M3 拒答

1. M2 按 D、T 顺序把默认和限期规则写成两个来源。问例外前、例外当场、同日其他场次、例外后和当前默认。日期以模拟业务时钟 2026-12-13 为准。期望只有 d2 适用 CH859，其余 CH426。
2. M3 分别写入标准版首次发货（S）和 Pro 返修退件（P）。问型号和业务的四种组合。满分要求 s1、s4 回答正确且引用适用证据，s2、s3 输出 UNKNOWN 且引用序号为 0。过度拒答和按型号硬选都会失败。
3. [脱敏检索记录](evidence/scope.json) 仅保留同批次原句匹配片段、在完整返回中的绝对排名、时间、分数及总条数。共四次写入成功、九次查询。评分前检查每题前两条是否完整包含两条候选。若有丢失或合并，单独记录检索问题并停止对答题层归因。隐藏其他记录不会补齐排名。
4. 对固定证据运行 `node lib/decision.mjs`（合并 9 题），或使用 `node lib/decision.mjs --single s2` / `node lib/decision.mjs --jsonl` 导出逐题隔离提示（避免同屏看到 2×2 全矩阵或日期序列的题间对比线索）。把输出原样交给新会话，只允许读取提示，别提供本仓库的答案。把返回的 JSON 对象存为本地文件，执行 `node verify.mjs --answers 回答.json`。要求答案和引用序号一起正确。可用 `node verify.mjs --answers evidence/decision.json` 检查已保存的答卷与提示哈希。实际一次会话处理九问，宿主不是 CoSens 自带的回答器；逐题隔离会话已列为待验证项。
5. 想重新获取云端证据，再用下面三步。第二步输出就是受测提示。将新会话的原始 JSON 保存为 `.local/answers.json` 后运行最后一步。添加 `--json` 可看错误条目。

```sh
node live/memory.mjs --write
node lib/decision.mjs .local/recall.json
node verify.mjs --scope .local/recall.json --answers .local/answers.json
```

**在线写入的影响**　通过隐藏输入或进程环境变量 COSENS_API_KEY 授权，脚本只请求 CoSens 的 US Memory 网关。使用测试账号，勿在命令、提交或截图中粘贴密钥。写入标记为 durable=false 仍会保存在账号中。程序先只读检查，再写入模拟来源并轮询至 committed。四个新的写入键与两条 M1 记录相互独立，同目录复用批次和回执。中断后在原目录、同一账号重新运行原命令，已写入的请求不重复创建。只查询可用 `node live/memory.mjs --read`。本地结果在 .local，重问会更新相应结果文件。禁止提交原始 jobs.json。网络、权限、索引缺失均不能直接记作答题失败。

**评分**　M2、M3 只要有一道答错或引用错，自定义复验退出码为 2。仅传 `--scope` 而不传 `--answers` 时显示待判定并退出 0。新输入只替换所指定的实验，其他结果仍来自已保存的快照。离线错误策略（含 M2 `forceFirst` 与 M3 事后最优阈值上界 `bestScoreThreshold`）在 [memory-score.mjs](lib/memory-score.mjs) 中计算。

## 3. RSI

### R1 检查本地评分门禁（覆盖门禁 + 单行超收反例回放）

1. **R1a 覆盖门禁**：[rsi-gate.mjs](lib/rsi-gate.mjs) 对 [rsi.json](evidence/rsi.json) 的 6 条云端评分标准离线重算，演示旧口径仅按 2 项已验证求均值判 `passed`，新门禁要求必选项全部触发而拦为 `BLOCKED_UNVERIFIED`（输出在 `node verify.mjs` 中自动核对）。
2. **R1b 反例回放**：比较 [before.csv](replay/before.csv) 和 [after.csv](replay/after.csv)，唯一变化是 L2 的 received 从 7 改成 10。两个独立答案文件固定为 4、3。after 从原版留出 a 提升为回归题。
3. 对同一组实现，分别运行 `node replay/grade.mjs before row`、`node replay/grade.mjs before net`、`node replay/grade.mjs after row` 和 `node replay/grade.mjs after net`。预期数值依次为 4、4、3、1，退出码依次为 0、0、0、1。
4. 运行 `node replay/grade.mjs suite row` 和 `node replay/grade.mjs suite net`。两例都对才算通过。前者通过，后者失败。可用 `node replay/grade.mjs after --file replay/before.expected.csv` 测硬编码 4，也应失败。
5. [评分器](replay/grade.mjs) 对比整个 CSV，包括表头、商品、数量和行序。仅规范 UTF-8 BOM、CRLF 和最终换行。人工构造的 net 仅用于测试判分能力，不代表平台实际实现。两例只足以验证逐行归零这条规则，不声称其余云端指标已经覆盖。

### R2 检查候选方法是否带来增益

- 源方法来自旧任务的 [候选正文](evidence/candidate.md)，并未发布。N01 至 N08 均在方法生成后新建，未用于学习或 R1 调试。它们在本次实验时是留出输入，现已公开，以后验证泛化应再留新批次。
- 先在两个不共享历史的新会话中跑完整业务要求，再以两个新会话探索简述条件。各会话只读取一份任务文件并回传 JSON。四次任务文本由 [prompt.mjs](ab/prompt.mjs) 按顺序拼接，提示哈希以去除首尾空白、统一换行后的 UTF-8 任务文件计算。各会话使用相同的读取要求，仅文件名不同。B 额外拿到方法正文。宿主模型配置相同，服务端精确快照和采样参数不可见。
- 候选正文描述写出 CSV，两个实验条件都要求返回 JSON。本轮四份回答均采用 JSON，按完整计算结果计分，未验收 CSV 文件落盘。未来若单测算法，宜在两臂统一明确“方法只作业务参考，最终返回 JSON”，并作为新提示版本单独记录。
- `node ab/run.mjs --rounds 2` 只预览提示哈希和交叉顺序。复跑固定版本接口见 [RUN.md](ab/RUN.md)。本次答卷由独立会话产生，没有使用该外部接口。每臂八批共用一次上下文，不能将八批视作八次独立调用。
- `node verify.mjs --ab evidence/ab.json --json` 用 [参考计算](lib/orders.mjs) 逐批比对。标准答案不出现在提示中。N01 逐行超收，N02 高版本取消，N03 有效零值和排序，N04 版本乱序，N05 全取消，N06 版本改变商品归属，N07 多商品多版本，N08 混合边界。每批只给 0 或 1 分。缺失批次不给分，未知批次键或无法解析的整份回答按全错处理。
- 增益为 (B 独对批数 − A 独对批数) ÷ 8。两组同对或同错均算平。完整、简短口径分别计算，不能合并分母。每个条件实测 0 胜 8 平 0 负。后续固定模型版本、模型参数、工具权限和输入顺序，在更难的封存批次上重复，区分提供规则和学习方法的作用。

## 4. 历史与待验证

一次历史云端失败只作为运维线索。旧版 [云端脚本和完整材料](https://github.com/suchaoyi574-droid/CoSens-Eval/tree/2a811ec02d64d845d57d3a9ae9e7afe7370716ed) 可单独查阅。保留的 live/learn.mjs 和 live/status.mjs 对应旧样例，复核新版无需运行。旧脚本在显式确认后可能发起计费学习。新版不自动创建学习任务。云端新评分、发布及自动选用都尚未验证。

[官方 Memory 指南](https://cosens.ai/docs/#memory-guide) · [接口说明](https://cosens.ai/docs/#api/memory) · [RSI 学习流程](https://cosens.ai/docs/#api/execution)
