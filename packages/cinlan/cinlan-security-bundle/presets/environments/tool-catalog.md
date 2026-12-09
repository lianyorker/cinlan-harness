# 工具目录数据（tool-catalog）

这份表只是数据与文档：`cinlan-security-toolkit` 的默认 `tools` 仍然是空数组，出厂 bundle 也不声明任何工具。装哪个工具，就从下表抄哪一行，加进你启用的环境模板的 `cinlan-security-toolkit` `config.tools` 里（见同目录的 `lab-local.patch.yml` 等四份模板）。

字段含义以 [toolkit 包 README](../../../cinlan-security-toolkit/README.md) 为准；这里只给常见工具的取值。

## 怎么加一行

```yaml
- id: cinlan-security-toolkit
  config:
    tools:
      - name: nmap
        probeArgv: ['{locator}', 'nmap']
        versionArgv: ['nmap', '--version']
        requiredFor: [recon, scan]
```

- `name` 必须等于命令的 `argv[0]`；没声明的程序 `security_exec` 一律拒绝。
- `probeArgv` 退出码 0 视为已安装。字面量 `{locator}` 在本机后端上换成本机平台的定位器（Windows 用 `where.exe`，POSIX 用 `which`），在远端后端上两种形式都跑一遍。
- `versionArgv` 可省略；声明了却读不出版本，工具状态是 `unknown` 而不是 `present`。
- `requiredFor` 只用于在工具缺失时推荐等价的已声明工具。
- `proxyArgs` 只在「命令在本机跑、流量走隧道从另一台主机出去」（`tunnelBackend`，仅 recon）时追加到命令行；字面量 `{socks}` 换成隧道的 `socks5h://127.0.0.1:<port>`。声明它等于断言该工具真的会把流量交给这个代理——无法强制，写错就是隧道调用的风险。没把握就别声明。

## 常见工具

| name | probeArgv | versionArgv | requiredFor | proxyArgs | 备注 |
|---|---|---|---|---|---|
| nmap | `['{locator}', 'nmap']` | `['nmap', '--version']` | recon, scan | 不声明 | `--proxies` 只吃 socks4，隧道出口是 socks5h，声明了会误导 |
| masscan | `['{locator}', 'masscan']` | `['masscan', '--version']` | recon, scan | 不声明 | 需要 root/管理员权限才能发原始包 |
| nuclei | `['{locator}', 'nuclei']` | `['nuclei', '-version']` | scan | `['-proxy', '{socks}']` | 模板目录另配，见 poc-kb 包 |
| nikto | `['{locator}', 'nikto']` | `['nikto', '-Version']` | scan | 不声明 | Perl 脚本，探测慢 |
| sqlmap | `['{locator}', 'sqlmap']` | `['sqlmap', '--version']` | exploit | `['--proxy', '{socks}']` | 只在已授权的验证阶段用 |
| gobuster | `['{locator}', 'gobuster']` | `['gobuster', 'version']` | recon, scan | 不声明 | 需要自带字典 |
| ffuf | `['{locator}', 'ffuf']` | `['ffuf', '-V']` | recon, scan | 不声明 | 需要自带字典 |
| whatweb | `['{locator}', 'whatweb']` | `['whatweb', '--version']` | recon | 不声明 | Ruby 实现 |
| curl | `['{locator}', 'curl']` | `['curl', '--version']` | recon, scan | `['--proxy', '{socks}']` | 本机与远端都常见，lab-local 模板默认声明 |
| wget | `['{locator}', 'wget']` | `['wget', '--version']` | recon | `['-e', 'use_proxy=yes', '-e', 'https_proxy={socks}']` | Windows 上通常没有 |
| git | `['{locator}', 'git']` | `['git', '--version']` | recon | 不声明 | lab-local 模板默认声明 |
| python3 | `['{locator}', 'python3']` | `['python3', '--version']` | recon | 不声明 | Windows 上常叫 `python`，按实际名字声明 |
| node | `['{locator}', 'node']` | `['node', '--version']` | recon | 不声明 | 出口探针的默认程序就是 node |
| proxychains4 | `['{locator}', 'proxychains4']` | 不声明 | 无 | 不声明 | 代理池的 wrapper 必须是已声明工具，否则 proxy-pool 一项是 need-config |
| dig | `['{locator}', 'dig']` | 不声明 | 无 | 不声明 | 出口 DNS 探针的程序也必须是已声明工具 |

## 声明前先确认

- 声明了却没装：preflight 的 toolchain 变成 `blocked`，`security_exec` 也会拒绝该工具。所以模板默认只声明本机常见的 node / git / curl。
- 一个后端上装了什么、另一个后端上没装，preflight 会逐后端报告；`security_exec` 只在选中的那个后端上要求 present。
- 想让工具「在本机跑、流量从别处出去」，只有声明了 `proxyArgs` 的工具能做，而且只允许 recon 动作。
