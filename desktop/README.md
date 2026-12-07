# 0xVETO for Mac

本地交互预览使用 React、TypeScript 和 Tauri 2。当前安装包面向 macOS 14 及以上版本的 Apple Silicon Mac。

## 体验

打开应用后，点击 **Enable protection** 进入本地演示会话。盾牌在 Rust 返回就绪状态时显示对勾，随后进入首页。在 **Total budget** 中点击大号金额可用键盘输入，也可以拖动滑块。金额范围为 500–5,000，键盘支持两位小数。点击币种胶囊展开选项，再次点击即可收起。可选择 USDT、USDC 或 MEC。**Review budget** 显示待确认的金额和单位，点击 **Save budget** 后一起保存在本机。再次打开应用并开启保护后会读回上次确认的预算，旧版本保存的金额按 USDT 读取。

预算保存在当前用户应用支持目录的 `app.zeroxveto.desktop/preview-budget.txt`。最近活动显示本次会话成功保存的记录。此预览使用本机数据，USB 钥匙识别、签署交易授权和交易所联调属于后续开发。

点击首页右上角的头像可体验 Google、Apple 或手机号模拟登录。手机号流程使用演示号码。登录方式仅保存在当前窗口内，再次点击头像可退出。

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
