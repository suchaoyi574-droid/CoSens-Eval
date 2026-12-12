# 按订单行最新版本汇总欠交

## 目的
从订单明细 CSV 生成 SKU 级欠交汇总文件 `shortage.csv`。

## 输入
- 订单明细文件（默认 `orders.csv`，实际路径由执行时提供），包含至少以下列：
  - `line_id`：订单行标识
  - `rev`：版本号（可比较的数值）
  - `sku`：商品编号
  - `ordered`：订购数量
  - `received`：已收数量
  - `status`：行状态（如 `OPEN`、`CANCELLED` 等）
- 输入文件路径与输出文件路径均为执行时参数，不要硬编码具体行或数值。

## 处理步骤
1. 读取订单明细文件，确认上述列存在；将 `rev`、`ordered`、`received` 按数值解析（若存在非数值或缺失，报出具体 line_id 及其 rev 值，不要静默丢弃）。
2. **按 line_id 取最新版本**：对每个 `line_id`，只保留 `rev` 数值最大的那一条记录；其余较旧版本必须完全忽略，不参与任何后续计算。
3. **排除已取消行**：在步骤 2 得到的最新版本记录中，`status` 为 `CANCELLED`（忽略大小写与首尾空白）的行整行剔除，不计入任何 SKU 的汇总。
4. **逐行计算欠交**：对每条剩余的有效行，计算行欠交量 `max(ordered - received, 0)`。逐行截断：若 `received` 大于 `ordered`，该行欠交记为 0，不得产生负值去抵扣其他行。
5. **按 sku 汇总**：把同一 `sku` 下所有有效行的行欠交量相加，得到该 SKU 的 `shortage`。
6. **决定输出行**：只输出至少有一条有效行的 `sku`；没有任何有效行的 SKU 不得出现。汇总欠交量为 0 的有效 SKU 仍必须保留在输出中。
7. **写出输出**：生成 `shortage.csv`，列恰好为 `sku,shortage`（表头为 `sku,shortage`），数据行按 `sku` 升序排列。数量列输出为整数，不带多余小数或千分位。

## 校验清单
- 每个 `line_id` 只有一条记录参与计算，且是 `rev` 最大的那条。
- 最新版本为 `CANCELLED` 的行未出现在任何汇总中。
- 单行 `received > ordered` 时该行贡献 0，未出现负值抵扣。
- 汇总值为各行截断后欠交量之和。
- 仅含有有效行的 SKU，且包含汇总为 0 的有效 SKU。
- `shortage.csv` 列恰为 `sku,shortage`，按 `sku` 升序。
- 可复核：将各 SKU 的 `shortage` 与逐行重算结果比对一致。

## 注意
- 规则固定不变的部分：去重依据为 `rev` 数值最大、排除 `CANCELLED`、行欠交为 `max(ordered - received, 0)`、按 `sku` 汇总、输出 `sku,shortage` 并按 `sku` 升序、保留零值有效 SKU。
- 实现工具不作限定（Python、SQL、电子表格等均可），只要满足上述规则。
- 可选用 `scripts/aggregate_shortage.py` 作为参考实现，按 `python scripts/aggregate_shortage.py <输入订单 CSV> <输出 shortage.csv>` 运行。