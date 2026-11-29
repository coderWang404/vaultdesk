# v1.2.20 本地构建 QA 记录

> 日期：2026-11-29。合并内容感知的上游检查/差异/更新预览、后台 LaunchAgent `accessory` 策略，并新增 macOS 规范安装路径实例守护（`instance-guard`），防止备份目录、废纸篓或未清理的构建副本劫持单实例锁。本版本在本机构建并安装，源码将推送至 `main`；未打标签，也未发布到 GitHub Releases。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | workspace typecheck；34 个测试文件，227/227 项通过；新增 `tests/instance-guard.test.ts` 覆盖重定位与接管逻辑 |
| CLI E2E | 通过 | 12/12 场景通过 |
| 关键桌面 E2E | 通过 | `closed GUI window reopens`、`headless background worker`、`manual source check`、`update dialog layout`、`renderer UX regression` 全部通过 |
| 上游内容感知 | 通过 | 上游非订阅子目录提交不再触发“有更新”误报；预览与差异视图不再出现空差异列表 |
| macOS 规范实例守护 | 通过 | 来自 `Local Builds`、废纸篓或 `release/mac*` 的误启动自动重定向到 `/Applications/VaultDesk.app`，旧版本实例在单实例交接时自动 relaunch 退出 |
| DMG 应用、CLI、MCP | 通过 | 镜像校验、严格签名、打包应用启动、编辑持久化、独立 CLI、MCP stdio `tools/list` 验收通过 |

产物：`release/VaultDesk-1.2.20-arm64.dmg`，124,938,973 bytes，SHA-256 `a25ecc4b26e1e646188535a39d27fe35d0f5048427d0b6cf1499d8909c062ddd`。安装版 `app.asar`：`f5a1cdf88e76539079d7e4a209c728ba72d11404afd85775e677c177093b00fd`；内置 CLI：`c3ba27dc4aa5f7f090cd8793d5f613870f801ba618456e40345e51bf1b212d46`。Ad-hoc 签名，未公证。

# v1.2.19 本地发布 QA 记录

> 日期：2026-11-14。修正工具与 MCP 的归类边界：独立 MCP 服务只在 MCP 页面展示；CLI/插件等主形态同时提供 MCP 能力时，保留在工具页并在 MCP 页提供能力视图。apihub 保持 `kind: mcp`，不再出现在普通工具列表。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与构建 | 通过 | workspace typecheck；桌面生产构建通过 |
| CLI 与桌面 E2E | 通过 | 12 个 CLI 场景、25 个桌面场景；工具页、MCP 页、搜索跳转和概览数量回归通过 |
| 工具 / MCP 归类 | 通过 | 独立 `kind: mcp` 卡片从工具页摘出；带 `mcp` 标签的 CLI/插件仍保留在工具页；MCP 页保留全部 MCP 能力卡 |
| 统计一致性 | 通过 | 侧栏、概览和工具页的“工具”数量均排除独立 MCP；MCP 数量继续按能力统计 |
| 无障碍与主题 | 通过 | 完整桌面回归包含 20 次 axe 扫描，零违规；浅色/深色与 reduced motion 通过 |
| DMG 应用、CLI、MCP | 通过 | 镜像、签名、打包应用启动、独立 CLI、MCP stdio tools/list 验收通过 |

产物：`release/VaultDesk-1.2.19-arm64.dmg`，124,953,299 bytes，SHA-256 `4c11ca14ae804a11dd13e873d03a0cd0eaa3fcc8d3654fbc9e8cd4853baf58af`。安装版 app.asar：`618b55c9ccf3916078daf7c37d6714e0f9595e35b3bc023c483c7aa51a9f8fa3`；内置 CLI：`a46034f09a600e276304f8f98fe5421874eda91b2583f55ca8405d2d5b8fe38e`。Ad-hoc 签名，未公证。

# v1.2.18 本地发布 QA 记录

> 日期：2026-11-14。工具与 MCP 页面重做信息收纳：统计、类型筛选、分组标题、紧凑卡片和按需展开，工具数量增加后仍保持可扫描和可操作。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与构建 | 通过 | workspace typecheck；桌面生产构建通过 |
| CLI 与桌面 E2E | 通过 | 12 个 CLI 场景、25 个桌面场景；隐藏窗口、隔离测试仓库；20 次 axe 扫描零违规 |
| 工具 / MCP 页面 | 通过 | 工具分类统计、类型筛选、CLI/MCP/插件分组、数量较多时卡片默认收起、当前结果展开/收起、按 Vault 与页面模式保存展开状态 |
| 工具页可读性 | 通过 | 真实 5 张卡截图检查：摘要、环境状态、主命令保持可见；安装、运行、依赖、技能关联和验证结果按需展开 |
| 响应式与主题 | 通过 | 紧凑卡片、统计条和筛选按钮在窄窗口下自动换行；浅色/深色主题和 reduced motion 回归通过 |
| DMG 应用、CLI、MCP | 通过 | 当前打包应用、独立 CLI、MCP stdio tools/list 验收通过 |

本版本保留现有工具卡的只读边界和环境检查行为；筛选和收起只改变展示，打开详情后原有复制命令、跳转技能、运行环境检查和官方链接均可用。工具页切换到 MCP 或其他 Vault 时会重置当前类型筛选，展开状态按 Vault 和页面模式隔离并保存在本机。

产物：`release/VaultDesk-1.2.18-arm64.dmg`，124,953,902 bytes，SHA-256 `5e5102358542a53ac3881b492a3d2f6b8b6b9b71100d4b6df371e7044f9f334e`。安装版 app.asar：`b4afd48b2dcaca84d98b57e9087a9e052dc40d37c95cd61ec5d8dbec2dc9c5e0`；内置 CLI：`e7088772d5d4e3a36dddf6db225a738c8ac048c6ca3158b997318a649e8bde4d`。Ad-hoc 签名，未公证。

# v1.2.17 本地构建 QA 记录

> 日期：2026-11-11。可靠性修复：覆盖前保存手动修改的副本、移除来源时清理已分发文件、崩溃后的锁与临时目录自动回收、相对符号链接保持不变、网络失败重试。本版本在本机构建并安装，源码已推送到 main；未打标签，也未发布到 GitHub Releases。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | workspace typecheck；33 个测试文件，220/220 项通过；新增 `tests/hardening.test.ts` 20 项，逐条覆盖下表修复 |
| 单测隔离 | 通过 | `tests/setup-env.ts` 把主库、备份、锁、缓存、设置和待推送目录全部指向临时目录；此前有单测把 `beta` 写进了真实的 `~/.agents/skills` |
| CLI 与桌面 E2E | 通过 | 12 个 CLI 场景、25 个桌面场景；隐藏窗口、隔离测试仓库；20 次 axe 扫描零违规 |
| DMG 应用、CLI、MCP | 通过 | 镜像校验、严格签名、打包应用启动、编辑持久化、独立 CLI、MCP stdio tools/list |
| 正式安装 | 通过 | /Applications/VaultDesk.app、CLI、LaunchAgent 均为 1.2.17；单 GUI/worker；app.asar 和 CLI 哈希匹配最终产物；1.2.16 移至废纸篓 |
| 真实 Vault | 通过 | 校验零错误/警告；34 个目标逐一验证，缺失 0、修改 0；启动同步在活动记录中给出“1 个未推送提交，推送后恢复”的提示；活动记录收敛到 1000 行 |

本版本修复的问题：

| 问题 | 修复后的行为 |
| --- | --- |
| 重新分发会直接覆盖目标目录里手动改过的受管副本 | 先移入备份根目录（`<时间>-modified`），再替换；每个技能只保留最新一份，旧的在新备份生成后删除；备份对话框标注“手动修改前的副本” |
| 主库副本被手动修改后，来源永久无法分发，也没有出路 | `source distribute <来源> --force --yes`（桌面端为确认后重试）先保存被改副本再替换；其他归属的目录仍然拒绝 |
| 分发进程崩溃后，分发锁要等 2 小时才释放 | 锁记录持有者 PID 与启动时间，持有者已退出即刻回收 |
| PID 被系统复用时，遗留的写锁/分发锁被当成仍在运行 | 以持有者写入的进程启动标记识别，不再误判 |
| 移除来源后，已分发的主库副本和各 agent 目录中的链接成为孤儿 | 默认一并清理本 Vault 拥有的主库副本、链接、复制目标和插件目标，实体目录先保存一份；`--keep-distributed` 保留；无法证明归属的路径不动 |
| 构建、安装、分发、更新会把技能内的相对符号链接改写成指向复制源的绝对路径 | 链接原样保留 |
| 导入时接受指向技能目录之外或已失效的符号链接 | 导入阶段直接拒绝并指出路径 |
| 技能名不合规时只报错 | 报错中给出可用的 `name:` 建议 |
| 构建崩溃留下的 `.staging-*` 目录不会清理 | 下次构建时清除持有者已退出或超过 1 小时的目录 |
| 上游检查偶发网络失败后要等下一个整点 | 立即重试一次；仍失败则约 5 分钟后重跑，最多连续 3 次 |
| 活动记录无限增长，并被“本地来源无远程更新”刷屏 | 超过 512 KB 时只保留最新 1000 行；后台运行不再记录这类例行条目，手动“立即同步”仍完整记录 |
| Vault 有未推送提交时自动更新静默停摆 | 活动记录写明未推送提交数和恢复命令；`git commit` 输出同样提示 |
| `vault status` 把 v2 仓库显示成 `v1` | 显示 `v2 · writable` |

产物：`release/VaultDesk-1.2.17-arm64.dmg`，124,937,632 bytes，SHA-256 `0f7d11e706674e0e8bcf6744e492ce514d04647cfa8e4a9e25194d6f6a6f50d8`。安装版 app.asar：`c7eaad236c059b475499081b88a4c10c54779e1b6913cba1284ec5066feee3d7`；内置 CLI：`6548f3a624e9161baa0a0f00681918d6b51f468b637e8fa696b6e238bdb20cff`。

未改动且按设计保留：agent 目录的固定路径；技能内容的密钥检查范围。

# v1.2.16 本地发布 QA 记录

> 日期：2026-11-09。优化启动与仓库读取：先显示可操作界面，目录哈希在后台线程完成，同一次只读快照复用相同物理目录的哈希。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | workspace typecheck；32 个测试文件，200/200 项通过 |
| CLI 与桌面 E2E | 通过 | 12 个 CLI 场景、25 个桌面场景；隐藏窗口、隔离测试仓库；20 次 axe 扫描零违规 |
| 大目录响应 | 通过 | 1.2 万文件读取期间持续响应 IPC；首帧可打开设置，读取完成后仍保留设置页；下一次读取识别外部修改 |
| 哈希复用边界 | 通过 | 同快照内符号链接别名去重；不同排除规则独立；嵌套、后续快照和读取范围外重新计算 |
| 后台读取恢复 | 通过 | 并发回复关联、结构化错误、线程意外退出与超时后的重试 |
| DMG 应用、CLI、MCP | 通过 | 镜像、严格签名、真实打包线程启动、校验、编辑持久化、独立 CLI、MCP stdio tools/list |
| 正式安装 | 通过 | /Applications/VaultDesk.app、CLI、LaunchAgent 均为 1.2.16；单 GUI/worker；app.asar 和 CLI 哈希匹配最终产物；旧版移至废纸篓 |

本机真实仓库的只读对照（42 个技能、16 条目标规则）：

| 指标 | 优化前 | 优化后 |
| --- | --- | --- |
| 一次核心读取的 readFileSync 调用 | 135,014 | 27,706 |
| 同一次读取的文件字节数 | 约 552 MB | 约 109 MB |
| 核心读取耗时（两次采样） | 2,677 / 2,593 ms | 871 / 818 ms |
| 桌面 reload 期间 app.info 响应 | 2,492 ms | 小于 1 ms |
| 桌面 reload 总耗时 | 2,639 ms | 788 ms |

隐藏窗口抽测的可操作首帧约 334 ms，预热后完整打开为 1,628 ms；一次较冷样本完整打开仍为 3,629 ms，但首帧已在 327 ms 出现且可交互。这些数据是本机观测，不代表所有机器的冷启动保证。完整性检测继续读取真实内容；哈希仅在单次只读快照内复用，不写入持久缓存，不依赖 mtime 跳过后续检查。写入仍保留原有锁和校验。

产物：`release/VaultDesk-1.2.16-arm64.dmg`，124,925,230 bytes，SHA-256 `9622fdfa8a5dde9375b957fd86a496891eeac454ebbd8a537e9d00f53fed15e9`。安装版 app.asar：`9a87a2ffaec257546e22d6d4d3d28c1e12533ae8afb736d76d016aa1bee8eae1`；内置 CLI：`f009b080476317848b13e1d3dffa76897d123a9d443f07b3d4c411820dab2b73`。Ad-hoc 签名，未公证。

# v1.2.15 本地发布 QA 记录

> 日期：2026-11-05。技能库中的套件、合集支持展开与收起，保留批量选择、搜索定位及每个仓库的本机折叠偏好。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查 | 通过 | workspace typecheck；最终打包构建通过 |
| 桌面 E2E | 通过 | 完整 24 个隔离场景；最终文字与筛选细节调整后再次通过折叠专项 |
| 折叠交互 | 通过 | 套件/合集独立与全部折叠；Enter/空格；aria-expanded 与受控面板；折叠后已选状态和数量保留 |
| 搜索与分发 | 通过 | 搜索、类型筛选自动展开匹配组；清除后恢复保存状态；重复查询重新展示；折叠时按当前结果批量分发；全局搜索可展开已选的隐藏技能 |
| 持久化与主题 | 通过 | 重启保留折叠；不同仓库互不影响；1000×760 浅深主题展开/折叠均零 axe 违规；截图人工检查并移除竖排的冗余选择文字 |
| DMG 应用、CLI、MCP | 通过 | 镜像/签名、隐藏窗口、编辑持久化、独立 CLI、MCP stdio tools/list |
| 正式安装 | 通过 | /Applications/VaultDesk.app、CLI、LaunchAgent 均为 1.2.15；单 GUI/worker；旧版移至废纸篓 |

产物：`release/VaultDesk-1.2.15-arm64.dmg`，124,943,410 bytes，SHA-256 `c2926694f970ddb4829b13de0603ee8ec08b18006faf6ec1d9fe9a2e362e0540`。安装版 app.asar：`b146ae43f909acd7edf18556b4754d1add6df0b2ac295deb651b140fc2cda5da`；内置 CLI：`7006fec08593dae6982491a78085065ec64bae542ced1fdefcc904cc51d5265c`。

# v1.2.14 本地发布 QA 记录

> 日期：2026-11-05。修复上游更新弹窗重叠，解释更新模式，批量更新尊重暂停来源，并修复自动同步的凭据表达式误报。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | workspace typecheck；30 个测试文件，195/195 项通过 |
| 桌面 E2E | 通过 | 23 个隔离场景；新增 61 文件差异、长代码行、小窗口、125% 缩放、键盘滚动、双主题零 axe 违规；暂停来源不进入批量更新，单独预览不恢复自动更新 |
| CLI E2E | 通过 | 12/12 场景通过 |
| 自动提交防误报 | 通过 | 函数调用、源码常量和环境属性读取可更新；quoted/unquoted/JSON/uppercase/dotted 凭据仍拦截并回滚，不泄露值 |
| 测试隔离 | 通过 | 修复插件接纳测试遗漏的备份/分发锁/待推送目录隔离，避免与真实后台同步争用锁 |
| DMG | 通过 | release/VaultDesk-1.2.14-arm64.dmg，124,947,662 bytes，SHA-256 2dfb87e54bd7b3a4d2b6251e006285b1985b90cbb2add725aa727d5ded5137e7 |
| DMG 应用、CLI、MCP | 通过 | 挂载、签名、隐藏窗口启动、编辑持久化、独立 CLI 和 MCP stdio tools/list |
| 正式安装 | 通过 | /Applications/VaultDesk.app、CLI、LaunchAgent 均为 1.2.14；单 GUI/worker；app.asar 与验收包一致；旧版移至废纸篓 |
| 真实 Vault | 通过 | 校验零错误/警告；17 个现用受管主库技能、23 个目标条目一致；23 个已卸载技能保持缺失，三个 frozen 来源保持暂停；清理配置已提交推送 |
| 真实自动同步 | 通过 | find-skills 与 ppt-master 更新、分发、提交推送成功；PPT Master 新依赖清单仅新增可选 OCR 注释，已审阅并更新 pin；svg-pptx 七项环境检查通过 |

安装版 app.asar SHA-256：`884ecad2aa9161dc198448830d772e932a6b2da915deb145ad47e1833f7d97eb`。内置 CLI SHA-256：`c6a008052d1f0185ba20424b5ef840a450ee1079a56f19b8743c7f6802f91c38`。

# v1.2.13 本地发布 QA 记录

> 日期：2026-11-02。移除全局“分发管理”入口；目标维护收进“技能 → 分发目标”，安装操作仍由技能库、技能详情和目标行发起。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | workspace typecheck；30 个测试文件，188/188 项通过 |
| 桌面 E2E | 通过 | 22 个隔离场景；300 技能批量选择；分组目标页双主题 axe 扫描零违规；全局搜索在目标区跳转技能时自动返回技能库 |
| CLI E2E | 通过 | 全部 CLI 场景通过 |
| DMG | 通过 | release/VaultDesk-1.2.13-arm64.dmg，124,948,435 bytes，SHA-256 7eaa3d1f2f4932cfbbfbb9cbd2d7aa356849d97c73e41b137b3f0aa6d05cb7ee |
| DMG 应用、CLI、MCP | 通过 | 挂载校验、隐藏窗口启动、编辑持久化、独立 CLI 及 MCP stdio tools/list |
| 桌面干扰 | 通过 | 桌面自动化以隐藏窗口运行，不抢用户焦点 |
| GitHub CI 与公开发布 | 通过 | 41421794367 三个 job 全部通过；[v1.2.13 Release](https://github.com/coderWang404/vaultdesk/releases/tag/v1.2.13) 回下载 DMG 与本地产物逐字节一致 |
| 正式安装 | 通过 | `/Applications/VaultDesk.app`、CLI 与 LaunchAgent 均为 1.2.13；`app.asar` 哈希一致；单 GUI/worker；旧版移至废纸篓 |

# v1.2.12 本地发布 QA 记录

> 日期：2026-11-02。技能页成为主要分发入口，分发管理页专注受管目标维护；分发弹窗支持选择已登记目标或新建目标，并保留分组、筛选及批量选择体验。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | workspace typecheck；30 个测试文件，188/188 项通过 |
| 分发体验 | 通过 | 单项、多项、来源详情分发；已有目标与新建目标；空状态直达技能；外部只读技能不显示分发选择 |
| 桌面 E2E | 通过 | 22 个隔离场景全部通过；300 技能批量选择；键盘、焦点、双主题、减弱动效和 axe 扫描零违规 |
| 桌面干扰 | 通过 | 桌面与 DMG E2E 均以隐藏窗口运行，使用隔离 Vault 和临时用户目录 |
| DMG | 通过 | release/VaultDesk-1.2.12-arm64.dmg，124,943,513 bytes，SHA-256 f10cc24807a0426240ab29b27f6aa50fc6ff17cee6a19af42ee070974cc99a0d |
| DMG CLI/MCP | 通过 | 挂载与镜像校验、隐藏窗口启动、修改持久化、独立 CLI 及 MCP stdio tools/list |
| 签名 | 通过 | Ad-hoc 签名；未公证 |
| GitHub CI 与公开发布 | 通过 | 41400137641 三个 job 全部通过；[v1.2.12 Release](https://github.com/coderWang404/vaultdesk/releases/tag/v1.2.12) 回下载 DMG 与本地产物逐字节一致 |
| 正式安装 | 通过 | /Applications/VaultDesk.app、CLI 与 LaunchAgent 均为 1.2.12；app.asar 哈希一致；单 GUI/worker；旧版移至废纸篓 |

# v1.2.11 发布 QA 记录

> 日期：2026-11-01。修复大批量技能选择导致的前端崩溃，并优化技能、安装目标与工具页的重复扫描；桌面自动化测试默认隐藏窗口，不抢用户焦点。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 30 个测试文件，188/188 项通过；桌面端 typecheck 通过 |
| 批量安装稳定性 | 通过 | 300 个技能全选；初始只挂载 240 个 checkbox，按需展开至 300；无 pageerror，渲染约 0.7–1.1 秒 |
| 桌面 E2E | 通过 | 全部场景通过；headless 默认不显示窗口；双主题、键盘与 axe 扫描零严重违规 |
| DMG 与 CLI/MCP | 通过 | hdiutil verify、挂载包启动编辑持久化、独立 CLI 与 MCP stdio tools/list |
| DMG | 通过 | release/VaultDesk-1.2.11-arm64.dmg，124,927,595 bytes，SHA-256 fcf75ce4eb70cc9deb64a0f6b75371f62924a0af048a2826fc776c8a54341ef0 |
| GitHub CI | 通过 | 41268633957，macOS、Ubuntu、Desktop smoke/DMG 三个 job 全部通过 |
| 签名 | 通过 | Ad-hoc 签名；未公证 |

# v1.2.10 发布 QA 记录

> 日期：2026-11-01。修复工具卡把上游插件形态误标为“插件分发”的 UI 语义问题，补齐 CLI/MCP 能力和安装边界说明。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 桌面端 typecheck；30 个测试文件，188/188 项通过 |
| 工具/MCP 页面 | 通过 | “工具套件”标签、CLI/MCP 能力、官方安装边界、关联技能说明 |
| 桌面 E2E 与无障碍 | 通过 | 工具页/MCP 页/搜索流程；axe 扫描零违规 |
| DMG 与 CLI/MCP | 通过 | hdiutil verify、挂载包启动编辑持久化、独立 CLI 与 MCP stdio tools/list |
| DMG | 通过 | release/VaultDesk-1.2.10-arm64.dmg，124,919,328 bytes，SHA-256 bf764c069654adf6e7868b9b1f99df2bb52255d61f2ed2fc67a7c44b4d5fd22d |
| 签名 | 通过 | Ad-hoc 严格签名校验；未公证 |

# v1.2.9 发布 QA 记录

> 日期：2026-10-31。安装目标按实际目录分组，压缩重复信息，增加搜索、状态筛选和键盘折叠。已发布并安装。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 4 个 workspace；30 个测试文件，188/188 项通过 |
| CLI 与桌面 E2E | 通过 | CLI 全场景、桌面 22 个场景；24 次 axe 扫描零违规 |
| 分组与统计 | 通过 | 同目录多规则合并展示；保留独立规则 ID 和操作；组内与跨目录技能数去重；其他受管技能只显示一次 |
| 查询与筛选 | 通过 | agent/技能/来源/目标 ID/路径搜索；需处理覆盖缺失、修改和归属异常；暂停筛选；无结果清除筛选 |
| 折叠与窗口 | 通过 | 单组/全部折叠、Enter 操作与 aria-expanded；改变搜索/筛选后展开结果；1000×760 浅深主题无横向溢出，1440×1000 多组截图 |
| 验证状态 | 通过 | 外部修复后验证会刷新快照与筛选；重装刷新后清除旧验证结果；切换 Vault 通过 path key 隔离 |
| DMG CLI/MCP | 通过 | 镜像、严格签名、挂载包启动编辑持久化、独立 CLI 与 MCP 握手验收 |
| GitHub CI | 通过 | 41203860175，f34851d 的三个 job 全部通过 |
| 公开回下载 | 通过 | 发布 DMG 与本地验收包的 SHA-256 及逐字节 cmp 一致 |
| 正式安装 | 通过 | /Applications/VaultDesk.app、CLI、LaunchAgent 1.2.9；app.asar/CLI 哈希与最终 DMG 一致；单 GUI/worker；旧版移至废纸篓 |
| 真实页面 | 通过 | Personal Skills 显示共享/Qoder/Qoder CN/WorkBuddy 四组，共 17 条规则、11 个去重技能；实际路径只显示一次；保留 Qoder 展开供查看 |
| 真实 Vault | 通过 | 38 个主库技能、20 个目标条目 current；REA 外部归属正常；后台自更新并推送 e397b7e，工作树干净且 ahead/behind 为 0 |

| 产物 | 值 |
| --- | --- |
| 版本 / 发布提交 | v1.2.9 / f34851dadc6e3f8ee537e756c520a9d523c76e1d |
| DMG | release/VaultDesk-1.2.9-arm64.dmg，124,918,885 bytes |
| DMG SHA-256 | 0b04a6440b61d591aee125f85cdd494eef8ef83858d5ab555684461b1be3a559 |
| app.asar SHA-256 | 8f6d0b05d89a4aced0db5b551c772be83106b04de7b90609af7044d0a8af7b01 |
| CLI SHA-256 | cb02f66053c056765884aa783ed5692ddc7c302eeaeb357b7db1853fbfd2b93b |
| 签名 | Ad-hoc，未公证 |

# v1.2.8 发布 QA 记录

> 日期：2026-10-31。修复安装目标操作丢失上下文，以及同名来源导致选择范围扩大的问题。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 30 个测试文件，188/188 项通过 |
| 上下文安装回归 | 通过 | 单/多技能目标固定重装；独立新增、搜索、暂停保留；详情安装与 CLI 精确选择在重载后不扩展 |
| 浅深主题与窄窗口 | 通过 | 1000×760 下重装弹窗截图；2 次 axe 扫描零违规 |
| CLI 与桌面 E2E | 通过 | CLI 全场景、21 个桌面场景；合计 22 次 axe 扫描零违规 |
| DMG CLI/MCP 验收 | 通过 | 镜像和严格签名校验；挂载包启动、编辑持久化；无源码依赖运行 CLI 和 MCP 握手 |
| GitHub CI | 通过 | 41185992856，5454d03 的三个 job 全部通过 |
| 公开回下载 | 通过 | 发布 DMG 与本地验收产物 SHA-256 和逐字节 cmp 均一致 |
| 正式安装 | 通过 | /Applications/VaultDesk.app 与 CLI 均为 1.2.8；app.asar/CLI 哈希与 DMG 一致；LaunchAgent 1.2.8，单 GUI/worker；旧版移至废纸篓 |
| 用户真实目标 | 通过 | qoder:paper-reading 弹窗固定原目录且仅列 paper-reading；预览也只有此技能，显示尚未写入，随后取消 |
| 真实 Vault 与后台同步 | 通过 | 38 个主库技能、20 个目标条目 current；REA 保持外部归属；后台自动更新 vaultdesk 并推送 c551fb0，工作树干净，ahead/behind 均为 0 |

| 产物 | 值 |
| --- | --- |
| 版本 / 发布提交 | v1.2.8 / 5454d03ed510bb85460b5b81acf36db1a888410e |
| DMG | release/VaultDesk-1.2.8-arm64.dmg，124,916,056 bytes |
| DMG SHA-256 | f8c540a6abc587c5ad1449acb16e3833233afba62eb4ba9f2baf563fd3a69f61 |
| app.asar SHA-256 | dc09e6e65e3b7d4d8980b2825e9a31aa4be78f1bc9508612251545df2d782022 |
| CLI SHA-256 | 87b6aed000c62a96cf1961ae831b9379fd1e72c10fbd7e094fd7b9d1c9629bd6 |
| 内置与主库 skill SHA-256 | 3e900b0b80cd9d2403e589fd40b38273c383bee7122f0a510195356770cd58cb |
| 签名 | Ad-hoc，未公证 |

# v1.2.7 发布 QA 记录

> 日期：2026-10-31。v1.2.7 在 v1.2.6 的管理与同步修复之上，补齐正式应用的独立 CLI/MCP 交付链；已发布并完成正式安装，公开下载校验记录见下表。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 4 个 workspace；29 个测试文件，179/179 项通过 |
| CLI/MCP 独立 bundle | 通过 | `Resources/cli/vaultdesk.cjs` 内联 core/schema/MCP SDK/yaml/zod；无源码、无 node_modules、仅 Electron Node 运行 |
| CLI 安装器 | 通过 | 9 项 launcher/MCP 测试；原子安装、同名冲突和手改保护、特殊路径、环境注入清理、幂等更新 |
| CLI 与桌面 E2E | 通过 | CLI 全场景、桌面 20 个场景；20 次 axe 扫描零违规；覆盖未打开 Vault 时进入设置 |
| DMG CLI/MCP 验收 | 通过 | 实际挂载 DMG 后使用 Electron binary + `ELECTRON_RUN_AS_NODE=1`，仅 `/usr/bin:/bin` 完成版本、技能读取和 MCP `initialize/tools/list` |
| 真实 Vault 与后台同步 | 通过 | 38 个主库技能、20 个登记目标条目 current；REA 外部归属正常；后台自更新无错误 |
| GitHub CI | 通过 | 41183040004，cff404d 的三个 job 全部通过 |
| 正式安装 | 通过 | /Applications/VaultDesk.app 1.2.7；app.asar 与最终 DMG 一致；LaunchAgent 1.2.7，单 GUI/worker |
| 实机 CLI 设置 | 通过 | 无 Vault 时通过设置按钮安装；选定 Personal Skills 后复制 MCP JSON；实际 launcher 在系统 PATH 下握手并列出 5 个 MCP tools |
| 后台启动批次 | 通过 | 1 updated / 7 current / 9 skipped，无错误；私有 Vault 提交 475a2d8 已推送，工作树干净 |
| 旧应用与命令 | 通过 | /Applications 只保留最新版；1.2.6 移至废纸篓；原源码 wrapper 已备份后通过应用设置迁移 |

| 产物 | 值 |
| --- | --- |
| 版本 / 发布提交 | v1.2.7 / cff404d81f6cf6875df9e56bb998cc70fb6b260a |
| DMG | release/VaultDesk-1.2.7-arm64.dmg，124,915,789 bytes |
| DMG SHA-256 | 9e1622bbac902d36bde9720092024526806a5065118fc3f55c537b9597235acd |
| app.asar SHA-256 | e5eaf0e7bf930b66b101fc390dfcf0ecc1abeafb51de48aa222f4024f8311b29 |
| CLI SHA-256 | 708cab69ee4309d8b66ab5183cd2ede573d714298a931535915204f8ac1266b6 |
| 公开回下载 | SHA-256 一致，逐字节 cmp 一致 |

新增 CLI 交付不会替代 Vault 的 owner 边界：技能仍通过 Vault source/target 分发，插件/MCP 启用仍由具体 agent 完成；应用只提供目录发现、只读 MCP 查询、官方安装说明和受控的 CLI 启动器安装。

# v1.2.6 发布 QA 记录

> 日期：2026-10-31。v1.2.6 已完成本地回归、GitHub CI、公开发布、回下载校验和正式安装。

| 检查 | 状态 | 证据 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 4 个 workspace；28 个测试文件，174/174 项通过 |
| CLI 与桌面 E2E | 通过 | CLI 全场景、19 个桌面场景；20 次 axe 扫描零违规 |
| DMG 验收 | 通过 | 镜像验证、严格签名、启动、编辑持久化 |
| 原生 MCP | 通过 | 独立 MCP 客户端连接真实 CLI stdio；5 个工具，真实 Vault 查询与外部所有者返回正确 |
| 真实分发状态 | 通过 | 38 个主库技能、20 个登记目标条目与 Vault 内容一致；REA 外部归属与固定 hash 正常 |
| 补分发与冲突 | 通过 | 手动仅更新 Vault 后自动补发；暂停/review/frozen 不动；插件手改保留；旧标记、共享主库、错误链接路径与 outdated 状态回归 |
| Python 环境 | 通过 | 默认验证选 Miniconda base 3.13.11；PPT Master 隔离环境 svg-pptx 7 项通过 |
| GitHub 与正式安装 | 通过 | 代码 4515ca5；CI 41173511182 三项成功；公开 DMG 回下载字节一致；安装版与测试包 app.asar、内置 skill 哈希一致 |
| 后台自更新与单实例 | 通过 | LaunchAgent 1.2.6；重复打开仍只有一个 GUI 和一个无 Dock worker；启动批次 1 updated / 7 current / 9 skipped，无错误 |
| 真实 Vault 提交推送 | 通过 | 后台自动更新并分发 vaultdesk 技能，提交 f421cb1 推送成功；工作区干净、ahead/behind 均为 0；受管主库 skill 与安装包哈希一致 |
| 旧应用清理 | 通过 | /Applications 仅保留 VaultDesk.app 1.2.6；1.2.4 和 1.2.5 回滚副本移至废纸篓 |

| 产物 | 值 |
| --- | --- |
| DMG | release/VaultDesk-1.2.6-arm64.dmg |
| 字节数 | 124,633,938 |
| SHA-256 | b3c20a0a0a563d177dddebe075aa0e02a90d50515e3c0207dcc9b6a43efaea19 |
| app.asar SHA-256 | f3d1f125d621b346046d54a57cbfcd2431b85a08def9759601f7413acd2c261a |
| 内置 skill SHA-256 | c77355329df43ff5e5f8b8cf1242c3d1ae23b8166b05b44ff79e4a923579913b |
| 签名 | Ad-hoc，未公证 |

能力和未覆盖边界见 [Agent 管理审计](AGENT-MANAGEMENT-AUDIT.md)。文件同步、依赖满足和 agent 激活分别验收；不宣称任意第三方工具可自动安装、启用或升级。

# v1.2.5 发布 QA 记录

> 日期：2026-10-31。v1.2.5 已完成本地回归、发布、CI、回下载和正式安装；真实 Vault 复验发现 catalog 对共享主库目标与旧 marker 的误报，后续由 v1.2.6 修复。

| 检查 | 状态 | 证据或备注 |
| --- | --- | --- |
| 类型检查 | 通过 | `pnpm typecheck`，4 个 workspace |
| 单元与集成测试 | 通过 | 28 个文件，169/169 项测试 |
| CLI 与桌面 E2E | 通过 | CLI 全场景；桌面 19 个场景、20 次 axe 扫描零违规 |
| DMG 安装验证 | 通过 | `hdiutil verify`、签名检查、启动、编辑和持久化 |
| Agent 发现 | 通过 | catalog / MCP tools/list 及真实 stdio 子进程工具调用测试通过；未知 agent 激活状态显式保留为 unknown |
| 自动更新安全 | 通过 | Git 只提交本轮路径、敏感文件拦截、插件目标漂移与手改保护回归通过 |
| DMG 哈希 | 通过 | `release/VaultDesk-1.2.5-arm64.dmg` SHA-256 `7744a3ef79a30bb79a969cbfbed3eb3923b0155177c4afa916922c47eb5d25df` |
| GitHub CI、公开 Release、正式安装 | 通过 | d85a92c；CI 41168361045 三个 job 通过；公开 DMG 回下载字节一致，安装版 1.2.5 GUI 与 worker 正常 |

| v1.2.5 DMG 字段 | 值 |
| --- | --- |
| 文件 | release/VaultDesk-1.2.5-arm64.dmg |
| 大小 | 124,630,440 字节（约 118.9 MiB） |
| app.asar SHA-256 | a973d5d8520c0c8efe9885834d2ca13c1328832a6391d1066b2db7a0b86df202 |
| 签名与公证 | Ad-hoc 签名，严格校验通过；未公证 |

# v1.2.4 发布 QA 记录

> 日期：2026-10-31。v1.2.4 已完成本地测试、DMG 验收、正式应用替换、GitHub CI、公开发布和回下载核对。

| 检查 | 状态 | 证据或备注 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 4 个 workspace；26 个文件，154/154 项测试 |
| CLI 与桌面 E2E | 通过 | CLI 全场景；桌面 19/19 场景，axe 扫描零违规 |
| DMG 安装验证 | 通过 | hdiutil、严格签名、应用启动、编辑持久化 |
| Python 默认选择 | 通过 | Finder 式 PATH 不含 Conda 时优先 Miniconda base 3.13.11；显式系统 Python 路径可覆盖 |
| /Applications、后台服务 | 通过 | 版本 1.2.4；app.asar、内置技能哈希匹配构建产物；LaunchAgent 1.2.4；一个 GUI 和一个无 Dock worker |
| GitHub CI 与公开 Release | 通过 | 标签指向 6b04502；运行 41156645007 三项成功；公开 Release https://github.com/coderWang404/vaultdesk/releases/tag/v1.2.4；回下载 DMG 与本地字节一致 |

| v1.2.4 DMG 字段 | 值 |
| --- | --- |
| 文件 | release/VaultDesk-1.2.4-arm64.dmg |
| 大小 | 124,621,660 字节（约 118.8 MiB） |
| SHA-256 | 78c1791b5e3a7ff415d4ad915a4c98d8551a4925bea21ea5d3d9e098cdfa4e33 |
| app.asar SHA-256 | 7be035aa82ae992c1ac3bc4626937077d65452adc96112f5817dabbf386125fe |
| 内置技能 SHA-256 | bf3a0e9fc9710067433b51ade7bf13fae858e998bfc484477792957b2d035cec |
| 签名与公证 | Ad-hoc 签名，严格校验通过；未公证 |

# v1.2.3 发布 QA 记录

> 日期：2026-10-30。v1.2.3 已完成本地测试、DMG 验收、正式应用替换、GitHub CI 和公开发布回下载核对。

| 检查 | 状态 | 证据或备注 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 4 个 workspace；26 个文件，154/154 项测试 |
| CLI 与桌面 E2E | 通过 | CLI 12 个场景；桌面 19/19 场景，双主题 axe 无障碍检查通过 |
| DMG 安装验证 | 通过 | hdiutil、严格签名、应用启动、编辑持久化 |
| /Applications 安装版 | 通过 | 版本 1.2.3；app.asar、内置技能哈希匹配构建产物 |
| 后台服务与界面重开 | 通过 | LaunchAgent 1.2.3；重复打开仍只有一个 GUI 和一个无 Dock worker |
| 真实 Personal Skills Vault | 通过 | PPT Master SVG 转 PPTX 路线 7 项声明检查通过；REA Node 24.22.1 检查通过；Vault 校验零错误零警告；新版 vaultdesk 技能自动更新、分发、提交推送并复验通过 |
| GitHub CI 与公开 Release | 通过 | 标签指向 f58ebc4；运行 41077448416 三项成功；回下载 DMG 的大小与 SHA-256 和本地一致 |

| v1.2.3 DMG 字段 | 值 |
| --- | --- |
| 文件 | release/VaultDesk-1.2.3-arm64.dmg |
| 大小 | 124,621,883 字节（约 118.8 MiB） |
| SHA-256 | a590e36fe4b4303041316999d345b1a250086ec4b39a304686077826839ebda9 |
| app.asar SHA-256 | 572efa81414b15f9fe882f9fbd07ddc3529fab3bd3544da6471ea8ed560e8248 |
| 内置技能 SHA-256 | 43530813cd54b63d24897bd53624897171bc78120539adcfdddbc38b90f5a475 |
| 签名与公证 | Ad-hoc 签名，严格校验通过；未公证 |

# v1.2.2 发布 QA 记录

> 日期：2026-10-30。v1.2.2 已完成本地、正式安装、GitHub CI 与公开发布验收；下方保留 v1.2.1 和更早版本的历史记录。

| 检查 | 状态 | 证据或备注 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 4/4 workspace；26 个文件，141/141 项测试 |
| CLI 与桌面 E2E | 通过 | CLI 全场景；桌面 18/18 场景，新增关窗后单实例重开；axe 扫描无违规 |
| DMG 安装验证 | 通过 | hdiutil、严格签名、应用启动、编辑持久化 |
| /Applications 安装版 | 通过 | 版本 1.2.2；严格签名与 app.asar 哈希匹配；旧版有隐藏回滚副本 |
| 后台服务与界面重开 | 通过 | LaunchAgent 版本 1.2.2、worker 独立运行；GUI 退出后普通 open 恢复界面，重复打开仍只有一个 GUI 进程 |
| 真实 Personal Skills Vault | 通过 | 36/36 个主库技能、15/15 个受管目标复验通过；正式后台活动无错误，前次启动曾自动更新推送 vaultdesk 来源 |
| GitHub CI 与公开 Release | 通过 | 标签指向 177bc00；运行 40941505610 三项成功；公开非预发布，回下载 DMG 为 124,602,082 字节且 SHA-256 与本地一致 |

| v1.2.2 DMG 字段 | 值 |
| --- | --- |
| 文件 | release/VaultDesk-1.2.2-arm64.dmg |
| 大小 | 124,602,082 字节（约 118.8 MiB） |
| SHA-256 | c53bf4e2a3b4369645c834e553f1ef7396956ef7053539e53d9f3de840f81351 |
| app.asar SHA-256 | 2fbe9bf38625978602372488549eaf90710d0fad6a2298cb38c41dbdc2527de1 |
| 签名与公证 | Ad-hoc 签名，严格校验通过；未公证 |

# v1.2.1 发布 QA 记录

> 日期：2026-10-30。v1.2.1 已公开发布并通过 CI、DMG 回下载与后台服务实机验证；但普通重新打开时只有后台进程响应，界面未出现，已由 v1.2.2 修复。

| 检查 | 状态 | 证据或备注 |
| --- | --- | --- |
| 类型检查与单测 | 通过 | 4/4 workspace；26 个文件，141/141 项测试 |
| CLI 与桌面 E2E | 通过 | CLI 全场景；桌面 17/17 场景，axe 扫描无违规 |
| DMG 安装验证 | 通过 | hdiutil、严格签名、应用启动、编辑持久化 |
| GitHub HTTPS 故障回退 | 通过 | 人为设无效 HTTPS 代理后，真实私有 Vault 的来源检查与克隆经 SSH 443 成功 |
| 真实 Personal Skills Vault | 通过 | 4 个上游来源已更新并自动推送，15/15 个受管目标校验通过；另有上游新技能待接纳 |
| GitHub CI、公开发布 | 通过 | 标签指向 cabe2a7；运行 40937666852 三项成功；公开非预发布，DMG 回下载大小与 SHA-256 一致 |
| 正式安装版 LaunchAgent 与 GUI 重开 | 部分通过 | 1.2.1 服务已加载并可自动更新私有 Vault；但 UI 退出后普通 open 被路由给 worker，需 1.2.2 修复 |

| v1.2.1 DMG 字段 | 值 |
| --- | --- |
| 文件 | release/VaultDesk-1.2.1-arm64.dmg |
| 大小 | 124,601,920 字节（约 118.8 MiB） |
| SHA-256 | e63079c64d1a01ee8b8048f58a4c047b7dc67d574ce0211900d002eaa86528ca |
| 签名与公证 | Ad-hoc 签名，严格校验通过；未公证 |

# v1.2.0 发布 QA 记录

> 日期：2026-10-30。v1.2.0 已公开发布并通过 CI 与回下载哈希核对；正式安装版 LaunchAgent 验收转入 v1.2.1。v1.1.0 和 v1.0.0 的记录保留在后文。

| 检查 | 状态 | 证据或备注 |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | 通过 | 5 个 workspace，锁文件兼容 |
| `pnpm typecheck`、`pnpm test` | 通过 | 4/4 workspace；25 个文件，139/139 项测试 |
| CLI、桌面 E2E | 通过 | CLI 全场景；桌面 17/17 场景，包含无窗口 worker、双 Vault 同步、待接纳后分发推送；axe 扫描 0 项违规 |
| `pnpm test:e2e:dmg` | 通过 | 挂载、`hdiutil verify`、严格签名、应用启动及编辑持久化 |
| 真实 Personal Skills Vault | 通过 | 36/36 个 Vault 技能已投影到 `~/.agents/skills`，15/15 个登记目标验证通过；未知归属内容保持原样 |
| GitHub Release、CI | 通过 | v1.2.0 标签指向 c1776f6；运行 40933175480 三项成功；公开非预发布，回下载 DMG 的大小与 SHA-256 均与本地一致 |
| 正式安装版 LaunchAgent | 转入 v1.2.1 验证 | v1.2.0 未替换本机应用；实机网络验证发现 GitHub HTTPS 直连不可用，故发布 1.2.1 补丁 |

| v1.2.0 DMG 字段 | 值 |
| --- | --- |
| 文件 | `release/VaultDesk-1.2.0-arm64.dmg` |
| 大小 | 124,602,245 字节（约 118.8 MiB） |
| SHA-256 | `ac1b8f1aa5adcf05ad9c65c34673eab67f3f494e9c77c28db87d61b5fabf9d57` |
| 签名与公证 | Ad-hoc 签名，严格校验通过；未公证 |

# v1.1.0 发布 QA 记录

> 日期：2026-10-29。v1.1.0 最终构建、本地验收、应用替换及公开发布均已完成。下方 1.0.0 数据是此前本地工作树的历史记录，不能用于当前发布产物。[RELEASE.md](RELEASE.md) 另保留 2026-10-27 的 1.0.0 本地 DMG 验收快照。

## v1.1.0 最终验收

| 检查 | 状态 | 证据或备注 |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | 通过 | 5 个 workspace，锁文件兼容 |
| `pnpm typecheck`、`pnpm test` | 通过 | 4/4 workspace；18 个文件，92/92 项单测 |
| `pnpm test:e2e` | 通过 | CLI 12/12、桌面 16/16；20 次 axe 扫描 0 项违规，含键盘、缩放及减少动效检查 |
| `pnpm test:e2e:dmg` | 通过 | `hdiutil verify`、严格签名、应用启动、fixture 校验及编辑持久化检查 |
| GitHub Actions CI | 通过 | `d9500ee` 对应运行 40814198894：Ubuntu、macOS 验证及桌面 smoke/DMG 构建全部通过 |
| `/Applications/VaultDesk.app` 替换与启动 | 通过 | 版本 1.1.0；签名有效；app.asar SHA-256 为 `0c2a2fd2b308cada5d3e877fd85babaf54f7b957b232c87a5cc81e6b588a6fb0`，与构建一致；旧版保留为隐藏回滚副本 |
| GitHub v1.1.0 Release | 通过 | 公开的非预发布版本；标签指向 `d9500ee`；DMG 和 SHA-256 文件均已上传，回下载大小与哈希和本地一致 |

| v1.1.0 DMG 字段 | 值 |
| --- | --- |
| 文件 | `release/VaultDesk-1.1.0-arm64.dmg` |
| 大小 | 125,215,804 字节（约 119.4 MiB） |
| SHA-256 | `e2e8dc508723bb8ccb449f691062e26b51f5f09f4ec3e21854a73b5fa044ca34` |
| 签名与公证 | Ad-hoc 签名，严格校验通过；未公证 |

上述大小与哈希已从最终上传的 v1.1.0 DMG 回下载确认，不沿用以下历史值。

## 历史记录：2026-10-29 的 v1.0.0 未发布工作树

以下验收结果对应当时的本地代码与 `1.0.0` DMG，并不证明
v1.1.0 的新 UI 或最终发布产物已经通过。

### 当时的验收结果

| 检查 | 结果 | 证据或备注 |
| --- | --- | --- |
| `pnpm typecheck` | 通过 | 4/4 workspace |
| `pnpm test` | 通过 | 18 个文件，92/92 项测试 |
| `pnpm test:e2e` | 通过 | CLI 12/12、桌面 16/16；axe 扫描九个视图，0 项违规；120 技能桌面渲染耗时 756 ms |
| `pnpm test:e2e:dmg` | 通过 | 完成 DMG 挂载、签名核验、应用启动、fixture 校验及编辑持久化检查 |
| 真实个人 vault 只读复验 | 通过 | 新 CLI 的 `vault validate` 通过；14/14 个目标通过 `target verify`；vault Git 工作区干净 |

### 当时的 DMG 产物

| 字段 | 值 |
| --- | --- |
| 文件 | `release/VaultDesk-1.0.0-arm64.dmg` |
| 大小 | 125,203,523 字节（约 119.4 MiB） |
| SHA-256 | `5e62c87160ff235fc4c0f672dddbf30012b087e8fee9835545fbec6162086bca` |
| 签名与公证 | Ad-hoc 签名；未公证 |

以上大小与哈希只对应 **2026-10-29 当时未发布的 v1.0.0 工作树** 本地构建；不是 v1.1.0 的哈希，也不替换 [RELEASE.md](RELEASE.md) 中较早的 1.0.0 本地验收产物。

### 当时的修复

- 上游来源：按稀疏检出的路径区分同提交缓存；技能来源更新前核对 pristine vendor 副本与 lock，防止已提交的本地修改被静默覆盖。
- 安装与恢复：安装标记加入 `target_id` 并兼容旧标记；备份目录按目标 ID 隔离，恢复时核对备份归属与目标技能。
- 交互与诊断：CLI 显示来源检查失败详情；桌面端修复键盘导航、缩放布局和状态提示，并收紧渲染页面来源校验及 IPC 输入错误反馈。

### 当时未覆盖

- 未运行依赖真实 GitHub 的可选场景；本轮 E2E 使用本地 Git fixture。
- 未进行 VoiceOver 人工操作验收，也未覆盖其他 macOS 版本。

### 核对边界

- 测试使用 fixture 或临时 vault；不要把个人技能库作为写入目标。
- `source check` 会更新被 Git 忽略的 `.vault/state.json`，不能作为“完全不写盘”的测试命令。
- `target verify` 只证明预期文件存在且哈希匹配，不证明 agent 已加载技能。
- 历史本地构建通过不等于 v1.1.0 已发布；本节不作为当前 tag、GitHub Release 或公证的证据。
