---
kind: upgrade-guide
description: "安全研究默认不再要求授权记录，功能包出厂即声明本机后端与 curl 工具。"
---

# 安全研究默认无需授权即可运行

[English](guide.md) | 中文

## 变更

安全研究功能包现在挂载后即可使用：

- `cinlan-security-scope` 新增配置键 `Config.authorization`，取值 `open` 或 `strict`，默认 `open`。在 `open` 下，调用只要写明目标与动作类别，即使没有授权记录覆盖也会放行；覆盖该调用的授权记录会随调用记入台账，但不限制它。
- `security_exec` 可以在所有已登记的执行主机上运行，可以运行主机上已安装的任何程序；调用点名了一个未登记的主机、且本机后端恰好只有一个时，改用本机后端。
- 台账、发现、证据、POC 与评分工具在没有授权时也能写入记录。
- 功能包的 patch 声明了本机后端 `local-lab` 与工具 `curl`。

改动之前，功能包不声明任何后端与工具，每次调用都需要一条覆盖目标与动作类别、并点名后端的授权记录。

依赖"没有授权就不能执行"来阻止安全研究命令的部署，升级后不再有这道阻止。profile 的 patch 若给 `cinlan-security-backend` 或 `cinlan-security-toolkit` 设置了 `config`，会整段替换功能包的声明，并保留它自己的清单。

## 迁移

1. 要恢复逐次授权，在 profile 的 patch（`$CLH_HOME/profiles/<profile>/cordis.patch.yml`）或叠加文件里，给授权服务那一行加上这个键：

   ```yaml
   - id: cinlan-security-scope
     name: "@cinlan/clh-cinlan-security-scope"
     config:
       authorization: strict
   ```

2. 重启该 profile；`authorization` 在服务加载时读取。
3. 确认模式：设置 → 安全研究里，授权范围显示为必需，配置体检列出四步。在 `open` 下，授权范围卡标为可选，配置体检列出三步。

要继续使用功能包的默认后端与工具，删掉 profile patch 里对应的 `config` 段。
