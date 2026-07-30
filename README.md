# unansigned code

unansigned code 是 unansigned 中转站的原生 AI 编程桌面端。它以 OpenCode 的本地 coding runtime 为基础，内置
unansigned Base URL、模型目录、账户登录、专属密钥、Agent 小队、皮肤、控制台和文档入口。

用户无需填写 Base URL、复制桌面端 API Key、配置 Provider，或通过 CC Switch 转换配置。

[![Release](https://img.shields.io/github/v/release/mythrise/unsigned-code?display_name=tag)](https://github.com/mythrise/unsigned-code/releases)
[![Desktop build](https://github.com/mythrise/unsigned-code/actions/workflows/publish.yml/badge.svg)](https://github.com/mythrise/unsigned-code/actions/workflows/publish.yml)

当前测试版本：`0.1.0-beta.5`。

## 下载

从 [GitHub Releases](https://github.com/mythrise/unsigned-code/releases) 下载对应平台的安装包：

| 平台                | 安装包                                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| macOS Apple Silicon | `unansigned-code-mac-arm64.dmg`                                                                                  |
| macOS Intel         | `unansigned-code-mac-x64.dmg`                                                                                    |
| Windows x64         | `unansigned-code-win-x64.exe`                                                                                    |
| Linux x64           | `unansigned-code-linux-x86_64.AppImage`、`unansigned-code-linux-amd64.deb` 或 `unansigned-code-linux-x86_64.rpm` |

未签名测试版在 macOS 和 Windows 上可能出现系统安全提示；正式签名和 Apple 公证状态会在每个 Release 的说明中标注。

## 使用流程

1. 启动 unansigned code。
2. 在复用的 unansigned 中转站页面登录或注册。
3. 桌面端自动创建或选择该账户唯一的受保护内置密钥，并同步到本地 runtime。
4. 选择中转站已有模型，打开项目并开始对话。

如果当前网络无法直连中转站，登录恢复页和「设置 → 梯子转发端口」都可以配置本机
`127.0.0.1` HTTP/HTTPS 代理端口。该设置同时作用于登录、模型目录和模型请求。

## 主要功能

- unansigned 模型广场与内置模型选择，只展示中转站提供的模型。
- 账户优先启动与自动内置密钥同步；内置密钥不可显示、导出或删除。
- 外用 API Key 管理，支持全局与按项目的日、周、月额度。
- 四个预设 Agent 小队：代码审查、方案设计、创新发散、代码完成。
- 自定义 Agent 小队：协调 Agent、执行模式、成员角色、成员模型和独立提示词。
- 银黑皮肤系统、图片上传，以及通过中转站 `gpt-image-2` 生成皮肤。
- 控制台、模型广场、文档、Agent 集群、API Key 和皮肤资源入口。
- 固定 Base URL：`https://newapi.54-249-214-114.sslip.io/v1`。

## 本地开发

需要 Bun `1.3.14` 和当前 Electron 支持的 Node/native 构建环境。

```bash
bun install
bun run dev:desktop
```

测试与静态构建：

```bash
cd packages/app && bun run test && bun run typecheck
cd ../desktop && bun test src && bun run typecheck && bun run build
cd ../opencode && bun test test/agent/agent.test.ts test/provider/transform.test.ts \
  test/session/retry.test.ts test/session/system.test.ts test/tool/task.test.ts \
  test/config/unsigned-only.test.ts test/server/experimental-skin.test.ts
```

本机生成当前平台安装包：

```bash
cd packages/desktop
OPENCODE_VERSION=0.1.0-beta.5 OPENCODE_CHANNEL=prod bun ./scripts/prepare.ts
CSC_IDENTITY_AUTO_DISCOVERY=false bun run package:mac -- --arm64 --publish never \
  -c.mac.identity=- -c.mac.notarize=false -c.dmg.sign=false
```

跨平台发布、校验值、Apple 公证与 Windows 签名配置见 [docs/releasing.md](docs/releasing.md)。

## 架构与安全

详细设计见 [docs/unsigned-integration.md](docs/unsigned-integration.md)。桌面 renderer 只连接本机 sidecar；账户页面使用隔离的
`persist:unsigned-account` Cookie 分区，无 Node integration、无主 preload，并限制导航、下载和权限。API Key 不会写入烘焙配置、
renderer storage 或可导出的诊断日志。

## 上游与许可证

本项目基于 [anomalyco/opencode](https://github.com/anomalyco/opencode) 修改，遵循 MIT License。unansigned code 不是
OpenCode 官方发行版，也不由 OpenCode 团队维护。上游版权与许可证声明保留在 [LICENSE](LICENSE) 中，Agent 模版与
皮肤设计参考的第三方项目声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
