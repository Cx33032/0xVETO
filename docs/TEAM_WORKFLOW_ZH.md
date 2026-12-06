# 0xVETO 协同执行 Workflow（V2.0｜12/6 – 12/21）

> 本手册对齐 Chris 发布的《0xVETO 六人初步分工》、HARBOR 官网提交要求（`mec.me/en-US/hackathon/harbor`，截止 **北京时间 2026-12-21 23:59**）以及当前仓库真实代码与合约工具链。

---

## 一、快速答疑（团队成员最容易搞混的两件事）

1. **测试网跑合约/撤权的钱包，一定要队长的吗？**
   - **奖金发放钱包（官方要求）**：一定发往报名时填写的**队长 ME ID 所绑定的钱包**；提交表单也必须使用报名时的 Team Name 和队长 ME ID。
   - **测试网开发与撤权钱包（联调用）**：**不需要必须是队长**。任何人领到测试网 `MEC` 都可以部署合约和测金库。但要注意：`VetoMandateRegistry.sol` 的 `revokeGrant()` 校验 `onlyOwner`——因此**给 Chris 手机测试用的那份授权，必须用 Chris 手机测试钱包的地址调用 `registerGrant()`（或由他在手机页签发）**，他才能在手机上亲手撤权。
2. **TAP-15（`toolsSha256` 工具防篡改）要不要改 Solidity 合约？**
   - **不需要改合约 ABI**。本地 [src/mandate.js](https://github.com/mia03ther/0xVETO/blob/main/src/mandate.js) 已把 `toolsSha256` 拼进 `mandateHash` 原像，并在 [src/mcp-guard.js](https://github.com/mia03ther/0xVETO/blob/main/src/mcp-guard.js) 本地强制检查隐形 Unicode 字符与 `TOOLS_CHANGED`。合约结构零改动，Harry 和 Chris 可直接用现有 `abi/*.json` 开工。

---

## 二、阶段排期与关键交接

```
[Phase 0: 12/6–12/7 解锁日] ──▶ [Phase 1: 12/8–12/10 多线并行] ──▶ [Phase 2: 12/11–12/13 三方联调]
         │                                    │                                    │
  统一接口契约+ABI+领MEC              Chris: 桌面+手机页+OKX                 OKX接力 + 同grantId手机撤权
  部署Registry & Vault上链            Harry: Vault验证+分镜                 产出首批真实Tx Hash与录屏
                                      Mia: 接live RPC+MCP代理
                                      小贾: 用户流+验收表+英文稿
                                                  │
                                                  ▼
                      [Phase 3: 12/14–12/16 复现与锁素材] ──▶ [Phase 4: 12/17–12/21 剪辑与提交]
                                    │                                       │
                        897: 全新环境照README从头跑通                 Harry: 剪3-5分钟英文Demo短片
                        谭叔叔: 手机真机盲测+查链接                   小贾: 补齐英文README与Run Records
                        12/16 晚锁定所有视频与日志素材                队长: 12/21 23:59前提交核验
```

### 各成员当前可直接执行的操作

- **Mia（已就绪脚手架）**：
  - 本地 HTTP API：`npm run server`（端口 `8787`，接口见 [docs/API_CONTRACT.md](API_CONTRACT.md)）；
  - 合约编译与测试：`forge test`（Paris EVM `0.8.20`，6 个 Solidity 单测通过）；
  - 领到测试网 `MEC` 后，复制 `.env.example` 为 `.env` 填入私钥，执行 `npm run deploy:testnet` 一键部署 `VetoMandateRegistry` 与 `VetoVault` 并生成 `deployments/me-testnet.json`。
- **Chris（直接对接口开写前端 & OKX）**：
  - 拉取最新 `main` 后直接跑 `npm run server`，所有界面、状态枚举（`ACTIVE` / `PER_ORDER` / `HELD` / `PAUSED` / `REVOKED` / `BLOCKED`）和 `abi/*.json` 都可直接通过 `GET /api/state` 与 `GET /api/contracts` 获取；
  - 手机测撤权注意 Mixed Content：默认 ME RPC 为 `http://118.175.0.249:8545`（Chain ID `400`），手机端建议在本地 HTTP 局域网或钱包内测，或先确认官方 HTTPS RPC。
- **Harry（直接用仓库 Foundry 配置测金库）**：
  - 运行 `forge test -vv` 可离线验证 `VetoVault` 限额放行、超限 `revert`、单次例外绑定、白名单收款、重复订单防御及 `revokeGrant` 后阻断与管理员取回；
  - 等 Mia 或自己跑完 `npm run deploy:testnet` 后，用同一份 `deployments/me-testnet.json` 做真实测试网取证并同步推进 3–5 分钟 Demo 分镜与录屏收集（12/16 锁素材）。
- **小贾 / 897 / 谭叔叔**：
  - 小贾对照 [docs/API_CONTRACT.md](API_CONTRACT.md) 的状态表锁定 1 页用户流程、验收表与英文脚本；
  - 897 按 [README.md](../README.md) 从零复现 `npm start`、`npm test`、`npm run server` 与后续 `forge test`；
  - 谭叔叔在 Chris 手机页可用后用真机走一遍撤权，重点核验提示文案、钱包返回与区块浏览器链接。
