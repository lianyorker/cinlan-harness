# 在新机器上跑完第一次安全研究演练

[English](security-research-first-run.md) | 中文

本页把一台刚装好 clh 的机器带到一次已授权的 `security_exec` 调用和一份导出的报告。它假定这台机器从未挂载过安全研究组合包；每一步都给出要用的命令或路径，以及怎么判断这一步成功了。

## 开始之前

- 已安装 clh，并且你要用的 profile 已经启动过一次，因此 `$CLH_HOME/profiles/<profile>/` 已经存在（[贡献者环境](../development.zh.md)、[CLI 帮助](../cli-help.zh.md)）。
- `@cinlan/cinlan-security-bundle` 这个包对该 profile 可用：要么随安装一起交付，要么已经装进该 profile。
- 你知道命令在哪台主机上跑、那台主机上装了哪些工具。模板只声明 `node`、`git`、`curl`；你额外声明的工具必须真的装了，否则环境检测会把它报成 blocked。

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

验证：`clh --profile <profile> --dump-config` 打印组装后的条目树并退出、不启动应用，输出里能看到本组合包插入的十四行，从 `cinlan-security-range` 到 `client-ui-security-admin`。profile 解析不到的组合包在启动时会被报告为 skipped，其余层照常加载。

## 2. 启用一份环境模板

组合包自身的 patch 插入的插件行配置为空，所以刚挂上组合包的 profile 没有声明执行主机、没有声明工具、也没有出口探针端点。[组合包](../../packages/cinlan/cinlan-security-bundle/README.zh.md) 在 `presets/environments/` 下随包交付四份可直接复制的片段；第一次在本机演练，用 `lab-local.patch.yml`。

profile 的 patch 文件是顶层 YAML 数组，初始内容是 `[]`。把 `[]` 换成片段里以 `- id:` 开头的条目；文件里已经有条目时，在同一层级继续追加。单次启动也可以不复制，直接把片段带上：

```bash
clh --profile web --patch /path/to/presets/environments/lab-local.patch.yml
```

执行主机、工具与出口都是普通 Config 而不是 volatile，所以改完要重启该 profile；只有授权记录能在 profile 运行时写入。

验证：dump 里 `cinlan-security-backend` 有一个 `local` 后端 `local-lab`，`cinlan-security-toolkit` 有 `node`、`git`、`curl` 三条声明。重启之后，设置 → Security research → Execution hosts and egress 列出 本机（local-lab）。

## 3. 写授权记录

`security_exec` 拒绝任何动作、目标与当前时刻没有授权覆盖的调用，也拒绝没有点名后端的授权记录。`presets/environments/grants/lab-local.json` 就是给上面那份模板用的记录；把它复制进存储，并把 `targets` 与 `window` 换成你自己的：

```bash
cp presets/environments/grants/lab-local.json "$CLH_HOME/security/grants/lab-local.json"
```

去掉 `.json` 的文件名必须等于记录的 `id`。设置 → Security research → Authorization scope 通过拥有数据的服务写入同一条记录，也是浏览器里唯一能改授权记录的地方；各卡片由[设置页参考](../../packages/cinlan/client-ui-security-admin/README.zh.md)负责。存储在每次判定时都重读目录，所以手工复制的记录无需重启就能授权下一次调用。

验证：Authorization scope 卡片列出 `lab-local`。被存储拒绝的记录会连同它不构成授权的原因一起列出，所以 `targets` 写错、或 window 的起点不早于终点，都会在那里看到，而不是悄悄消失。字段规则由[授权范围 README](../../packages/cinlan/cinlan-security-scope/README.zh.md) 负责。

## 4. 探测环境

设置 → Security research → Environment check 对每个已声明的后端跑一次 preflight，Execution hosts and egress 会重跑出口探针。一次 preflight 读取连通性、主机密钥、跳板链、每一跳的可信度、出口、代理池、工具链、资源与 helper；每一项由[工具链 README](../../packages/cinlan/cinlan-security-toolkit/README.zh.md) 负责。

验证：对 `local-lab`，每一项都报 `ok`；`node`、`git`、`curl` 都装了时 toolchain 报 `ok`。声明了却没装的工具会让 toolchain 变成 `blocked`；要么在那台主机上装上，要么去掉这条声明。读不出来的项报 `unknown`，永远不会报成 `ok`。

## 5. 跑第一次演练

用 `security-research` 预设新建一个会话。该预设只在自己的会话里挂载授权守卫与 `security_exec`，所以普通会话两者都没有。

验证：会话面板的 security-research 区段显示该会话正在运行的预设；security-research 会话的 Environment 行显示已声明的执行主机数、授权记录数，以及上次探测找到的已声明工具数。让指挥对授权覆盖的一个目标跑一条命令：它会用动作类别、一个裸主机作为目标、以及某个已声明工具的 argv 调用 `security_exec`。被拒绝时，拒绝原因会点名缺哪个授权字段、哪个程序没声明、或哪个后端缺这个工具。

## 6. 导出报告

`security_report_export` 把某个演练的 Markdown 报告写到 `$CLH_HOME/security/reports/<engagementId>/report.md`，Security research 面板读的是同一个文件。

验证：该路径下存在这个文件，并且面板列出该演练的报告。

## 数据放在哪里

安全研究的每类记录都在 `$CLH_HOME/security` 下。下表给出每个路径的拥有者，以及构造它的源码行。

| 路径 | 拥有者 | 源码 |
|---|---|---|
| `~/.clh/security/ledger.db` | 台账存储 | `packages/cinlan/cinlan-security-store/src/index.ts:1034` |
| `~/.clh/security/grants/<id>.json` | 授权范围 | `packages/cinlan/cinlan-security-scope/src/index.ts:205` |
| `~/.clh/security/engagements/` | 台账存储，从磁盘导入一次 | `packages/cinlan/cinlan-security-store/src/index.ts:1044` |
| `~/.clh/security/reports/<id>/report.md` | 台账导出，面板读取 | `packages/cinlan/cinlan-security-ledger/src/index.ts:183`、`packages/cinlan/cinlan-security-range/src/index.ts:250` |

## 延伸阅读

- [安全研究组合包](../../packages/cinlan/cinlan-security-bundle/README.zh.md)——本组合包插入的行与随包交付的模板。
- [环境模板与工具目录](../../packages/cinlan/cinlan-security-bundle/presets/environments/tool-catalog.md)——装完一个工具后要声明的探测命令与版本命令。
- [执行后端](../../packages/cinlan/cinlan-security-backend/README.zh.md)——后端声明、ssh 链与代理池。
- [出口策略](../../packages/cinlan/cinlan-security-egress/README.zh.md)——另一台主机上的后端需要的探针端点与 DNS 探针。
- [授权范围](../../packages/cinlan/cinlan-security-scope/README.zh.md)——授权字段与拒绝码。
- [台账](../../packages/cinlan/cinlan-security-ledger/README.zh.md)——演练、资产、发现与报告导出。
