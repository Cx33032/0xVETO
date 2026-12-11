# 0xVETO for Mac

本地交互预览使用 React、TypeScript 和 Tauri 2。当前安装包面向 macOS 14 及以上版本的 Apple Silicon Mac。

## 体验

打开应用后，点击 **Enable protection** 进入本地演示会话。盾牌在 Rust 返回就绪状态时显示对勾，随后进入首页。在 **Total budget** 中点击大号金额可用键盘输入，也可以拖动滑块。金额范围为 500–5,000，键盘支持两位小数。点击币种胶囊展开选项，再次点击即可收起。可选择 USDT、USDC 或 MEC。**Review budget** 显示待确认的金额和单位，点击 **Save budget** 后一起保存在本机。再次打开应用并开启保护后会读回上次确认的预算，旧版本保存的金额按 USDT 读取。

预算保存在当前用户应用支持目录的 `app.zeroxveto.desktop/preview-budget.txt`。最近活动显示本次会话成功保存的记录。此预览使用本机数据，USB 钥匙识别、签署交易授权和交易所联调属于后续开发。

点击首页右上角的头像可体验 Google、Apple 或手机号模拟登录。手机号流程使用演示号码。登录方式仅保存在当前窗口内，再次点击头像可退出。

## 连接本地执行器

首页会每 4 秒读取本地执行器 `http://127.0.0.1:8787/api/state`。先在仓库根目录运行 `npm run server`（离线模拟）或 `npm run server:testnet`（ME 测试网 Chain 400）。连接后：

- 状态条显示各代理状态、物理钥匙状态和 ME 锚点（`ME-400 synced`、`Revoked on phone`、`Fail-closed`）。
- **Agents & keys** 卡片显示每个代理的剩余预算，可拔出或插回钥匙（`POST /api/mode`）。手机撤销后对应代理显示 `REVOKED` 印章，其他代理不受影响。
- 超出单笔上限或拔钥后的订单会出现 **Action needed** 横幅，在确认面板中可单次批准或拒绝。
- 代理因攻击被暂停时显示红色隔离卡片，附规则码和证明摘要，可点击 **Verify & resume on host** 恢复。
- 最近活动合并显示真实成交、拦截事件和本机预算记录，哈希可点击复制。

执行器未运行时状态条显示 `Executor offline`，订单保持失败关闭。如需改用其他地址，设置 `VITE_VETO_API`，并同步修改 `src-tauri/tauri.conf.json` 中 CSP 的 `connect-src`。

## 从源码运行

在 Apple Silicon Mac 上安装 Node.js 22.12 或更高版本、稳定版 Rust 与 Xcode Command Line Tools。进入本目录后执行：

```sh
npm ci
npm run tauri dev
```

## 构建安装包

```sh
npm run tauri build -- --bundles app,dmg
```

默认输出在 `src-tauri/target/release/bundle/dmg/`。设置 `CARGO_TARGET_DIR` 后使用对应 target 目录。当前发布配置使用本地 ad-hoc 签名。

发布版的样式策略按 SHA-256 放行 Liquid Glass、UI SDK 和 NumberFlow 的运行时样式。升级组件时需同步核对 `src-tauri/tauri.conf.json` 中的哈希，并在打包后的 Mac 窗口检查按钮与玻璃层是否对齐。

```sh
cargo test --manifest-path src-tauri/Cargo.toml --locked
```
