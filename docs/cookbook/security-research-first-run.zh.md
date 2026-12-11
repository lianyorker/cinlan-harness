# 在新机器上跑完第一次安全研究演练

[English](security-research-first-run.md) | 中文

本页把一台刚装好 clh 的机器带到一次 `security_exec` 调用和一份导出的报告。它假定这台机器从未挂载过安全研究组合包。组合包不需要授权记录就能工作：在出厂配置下授权守卫以 `open` 模式运行，组合包挂上之后，新会话立刻就能在本机执行命令。

## 开始之前

- 已安装 clh，并且你要用的 profile 已经启动过一次，因此 `$CLH_HOME/profiles/<profile>/` 已经存在（[贡献者环境](../development.zh.md)、[CLI 帮助](../cli-help.zh.md)）。
- `@cinlan/cinlan-security-bundle` 这个包对该 profile 可用：要么随安装一起交付，要么已经装进该 profile。
- 运行命令的那台机器上装了 `curl`。受支持的平台都自带它。

## 1. 挂上组合包

把组合包加进 profile 的有序组合包列表，即 `$CLH_HOME/profiles/<profile>/package.json`：

```json
{
  "clh": {
    "profile": {
      "bundles": [
        "@cinlan/clh-base",
        "@cinlan/clh-web-app",
        "@cinlan/cinlan-security-bundle"
      ]
    }
  }
}
```

保留 profile 已经选中的组合包，把这一个追加在末尾，因为后面的层覆盖前面的层。`clh plugin --profile <profile> add @cinlan/cinlan-security-bundle` 通过 pnpm 把包装进 profile 并选中它；当这个包来自 registry 时，得到的是同一个列表。

组合包自身的 patch 已经声明了第一次运行需要的两行：`cinlan-security-backend` 带一个名为 `local-lab` 的 `local` 后端，`cinlan-security-toolkit` 带 `curl` 工具。不需要其他配置。

验证：`clh --profile <profile> --dump-config` 打印组装后的条目树并退出、不启动应用。输出里能看到本组合包插入的十四行，从 `cinlan-security-range` 到 `client-ui-security-admin`，`cinlan-security-backend` 带后端 `local-lab`，`cinlan-security-toolkit` 带工具 `curl`。profile 解析不到的组合包在启动时会被报告为 skipped，其余层照常加载。

## 2. 选指挥预设并贴上目标

用 `security-research` 预设新建一个会话。该预设只在自己的会话里挂载授权守卫与 `security_exec`，所以普通会话两者都没有。把目标贴进第一条消息并开始运行。指挥把工作派给五个角色预设，由它们用动作类别、一个裸主机作为目标、以及某个程序的 argv 调用 `security_exec`。

验证：会话面板的 security-research 区段显示该会话正在运行的预设；security-research 会话的 Environment 行显示已声明的执行主机、`授权 开放`，以及上次探测找到的已声明工具数。设置 → 安全研究 → 授权范围 的标题是「授权范围（可选）」，并写明当前为开放模式。

## 3. 检查环境

设置 → 安全研究 → 配置体检 给出三步：声明执行主机、声明工具、开始探测。在 `open` 授权下，授权记录不是其中一步，授权存储里的记录只按原样列出。

验证：对 `local-lab`，每一项都报 `ok`；`curl` 装了时 toolchain 报 `ok`。声明了却没装的工具会让 toolchain 变成 `blocked`；要么在那台主机上装上，要么去掉这条声明。读不出来的项报 `unknown`，永远不会报成 `ok`。

## 4. 导出报告

`security_report_export` 把某个演练的 Markdown 报告写到 `$CLH_HOME/security/reports/<engagementId>/report.md`，Security research 面板读的是同一个文件。

验证：该路径下存在这个文件，并且面板列出该演练的报告。

## 可选：恢复逐项授权

默认不要求授权记录。要拒绝所有没有有效授权记录覆盖的调用，在 profile 的 `cordis.patch.yml` 里把 `cinlan-security-scope` 这一行的 `authorization` 设为 `strict`，然后重启该 profile：

```yaml
- id: cinlan-security-scope
  config:
    authorization: strict
```

在 `strict` 下，`security_exec` 拒绝任何动作、目标与当前时刻没有授权覆盖的调用，也拒绝没有点名后端的授权记录。授权记录在 设置 → 安全研究 → 授权范围 里写，那里是唯一能写授权记录的地方；该页随后重新给出四步。字段规则与拒绝码由[授权范围 README](../../packages/cinlan/cinlan-security-scope/README.zh.md) 负责。

## 可选：更多工具、远程执行主机与出口

工具声明只用于配置体检，不限制能运行什么：在 `open` 授权下，装了却没有声明的工具同样可以运行。要让体检列出某个已安装的工具，就在 `cinlan-security-toolkit` 的 `config.tools` 里加一行；常见工具的行在[工具目录](../../packages/cinlan/cinlan-security-bundle/presets/environments/tool-catalog.md)里。

[组合包](../../packages/cinlan/cinlan-security-bundle/README.zh.md) 在 `presets/environments/` 下随包交付可直接复制的片段，给需要比出厂配置更多的机器使用：本机的三个工具（`lab-local.patch.yml`）、一台经 ssh 到达的主机（`vps.patch.yml`）、一条跳板链、一个代理池。profile 只有在自己的 `cordis.patch.yml` 或 `--patch` overlay 里带上某一份才会生效，并且要重启。另一台主机上的后端还需要[出口策略](../../packages/cinlan/cinlan-security-egress/README.zh.md)的探针端点。

## 数据放在哪里

安全研究的每类记录都在 `$CLH_HOME/security` 下。下表给出每个路径的拥有者，以及构造它的源码。

| Path | Owner | Source |
|---|---|---|
| `~/.clh/security/ledger.db` | 台账存储 | `packages/cinlan/cinlan-security-store/src/index.ts` |
| `~/.clh/security/grants/<id>.json` | 授权范围 | `packages/cinlan/cinlan-security-scope/src/index.ts` |
| `~/.clh/security/engagements/` | 台账存储，从磁盘导入一次 | `packages/cinlan/cinlan-security-store/src/index.ts` |
| `~/.clh/security/reports/<id>/report.md` | 台账导出，面板读取 | `packages/cinlan/cinlan-security-ledger/src/index.ts`, `packages/cinlan/cinlan-security-range/src/index.ts` |

## 延伸阅读

- [安全研究组合包](../../packages/cinlan/cinlan-security-bundle/README.zh.md)——本组合包插入的行、它声明的配置，以及随包交付的模板。
- [环境模板与工具目录](../../packages/cinlan/cinlan-security-bundle/presets/environments/tool-catalog.md)——装完一个工具后要声明的探测命令与版本命令。
- [执行后端](../../packages/cinlan/cinlan-security-backend/README.zh.md)——后端声明、ssh 链与代理池。
- [出口策略](../../packages/cinlan/cinlan-security-egress/README.zh.md)——另一台主机上的后端需要的探针端点与 DNS 探测。
- [授权范围](../../packages/cinlan/cinlan-security-scope/README.zh.md)——授权模式、授权字段与拒绝码。
- [台账](../../packages/cinlan/cinlan-security-ledger/README.zh.md)——演练、资产、发现与报告导出。
