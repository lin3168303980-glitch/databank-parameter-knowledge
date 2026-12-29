# DataBank 底层原始参数档案规范

本规范定义 `databank-parameter-knowledge` 作为**个人底层原始参数证据档案仓**的目录职责、命名约定、证据等级与自动化校验标准。

> **跨仓边界**：本仓仅沉淀脱敏后的原始参数、品牌主表、纠偏记录与平台标签证据，与个人业务执行仓 `dmp-knowledge-base` 互补（只读溯源），与对外网站产品仓（`data-workbench` / `gta-site-config`）严格解耦。

## 1. 四层目录规范

| 目录 / 位置 | 角色 | 写入规则 |
| --- | --- | --- |
| `source-archives/` | 不可变原始归档包（`.zip` 等） | 只追加、不改写旧包；命名保留日期批次（如 `YYYYMMDD`） |
| `sources/` | 权威原始模型与标签文本 | 每个模型成对保存 `<id>.json` + `<id>-labels.txt`；原始主表存 `.tsv` + 批次说明 `DEPOSIT_README.md` |
| `data/` | **机器可读标准化索引（唯一推荐消费入口）** | 由 `scripts/build-index.ps1` 自动生成（`brand-ids.json`、`competitor-public-pools.json`）或经人工确认维护（`brand-corrections.json`、`category-id-translations.csv`） |
| 根目录旧 CSV | 历史兼容输入源 | `competitor-public-codes.csv` 与 `category-id-translations.csv` 仅为兼容 `build-index.ps1` 及早期引用保留；新消费方一律读 `data/`，且 `category-id-translations.csv` 须与 `data/` 保持字节一致 |

## 2. 命名与数据类型铁律

1. 新增规范文档、脚本与生成索引统一使用小写 ASCII / `kebab-case`（如 `docs/archive-standard.md`、`scripts/validate-archive.mjs`）。
2. 所有业务标识符（`brandId`、`sourceCrowdId`、`categoryId`、`itemIds`、`leafCategories`）**一律作为字符串保存与比对**，严禁转数值导致精度或前导零丢失。
3. 品牌纠偏记录（`data/brand-corrections.json`）优先于任何人群包名猜测（如已确证 `YSL/圣罗兰 = "20112"`、`CARSLAN/卡姿兰 = "48830"`，严禁混用）。

## 3. 五级证据标准

- `user-confirmed`：用户明确纠偏或确认
- `source-payload`：直接来自原始模型 JSON
- `ui-verified`：平台页面选择器或原生标签文本独立佐证
- `inferred`：仅由名称或邻近线索推测，**严禁直接用作可执行参数**
- `needs-review`：多源冲突或映射不完整，使用前必须人工核对

## 4. 新增批次与提交前必检流程

1. 将原始导出包原封不动放入 `source-archives/`，解压模型与标签文件到 `sources/` 并更新 `sources/DEPOSIT_README.md`；
2. 重新生成标准化索引并运行自动化校验：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-index.ps1
node scripts/validate-archive.mjs
```

3. 检查 `git diff` 确认无 Cookie、Token、账号凭据、客户明细或本机绝对路径后提交。
