# Cinlan Harness (`clh`)

[English](README.md) | 中文

> **这是一个 fork。** Cinlan Harness 构建于上游 Cinlan Harness 源码树
> （`dsh-v0.2.3-alpha.2`），并以自己的命令名（`clh`）、主目录（`~/.clh`）与
> 桌面身份分发。动手之前请先读
> `docs/dev/项目定调.md`：产品方向、官方与 fork 的边界、
> 三条挂载通道都由它定义。具有约束力的纪律是工作区宪章
> `.devin/rules/Cinlan Harness 二开宪章.md`。每一处对上游文件的改动都必须登记到
> [`docs/dev/upstream-touch-allowlist.txt`](docs/dev/upstream-touch-allowlist.txt)，
> 并由 `node scripts/cinlan/verify-upstream-untouched.mjs` 强制校验。
>
> 以下正文是上游 README，逐字保留，以便上游合并时保持可读。

# Cinlan Harness


Cinlan Harness（`clh`）是由 [Cinlan AI](https://cinlan.com) 开发的开源 agent harness（智能体框架）。

它构建于**一切皆插件**的架构之上，由 [Cordis](https://github.com/cordiverse/cordis) 驱动，其设计参见论文 [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512)。

文档：[https://cinlan-harness.github.io/cinlan-harness/](https://cinlan-harness.github.io/cinlan-harness/)

## 开发者预览

Cinlan Harness 处于 _开发者预览_ 阶段，正在快速迭代。**未来将出现破坏兼容性的变更。**

运行本项目前，请阅读[安全说明](SAFETY.zh.md)。

<a id="run"></a>

## 运行

### 通过 `npm` 运行

安装 `Node.js`，然后运行：

```sh
npx @cinlan/clh web
```

该命令默认会在 `http://127.0.0.1:3080` 启动 Web UI，本机启动时还会用默认浏览器打开页面。通过 SSH 启动时只打印宿主机 URL，因为本地转发地址由 SSH 客户端或编辑器持有。传入 `--no-open` 可仅运行服务器而不打开浏览器。详见 [Web UI 指南](docs/user/guide/index.zh.md)。

<a id="run-from-source"></a>

### 从源码运行

如需从仓库源码运行：

```sh
git clone https://github.com/cinlan-ai/cinlan-harness.git
cd cinlan-harness
pnpm install
pnpm run build
pnpm clh web
```

`pnpm run build` 会准备仓库产物。`pnpm clh web` 会直接使用这些已构建产物，不会重新构建。

## 社区与支持

- 通过 [GitHub Discussions](https://github.com/cinlan-ai/cinlan-harness/discussions) 提交反馈或 bug 报告。
- 为你的插件仓库添加 [`dsh-plugin`](https://github.com/topics/dsh-plugin) 话题，便于被发现。
- 欢迎加入 Cinlan Harness 企微群！扫描下方二维码填写入群问卷，小助手会定期发送入群邀请。

<table>
  <thead>
    <tr>
      <th align="center">入群问卷</th>
      <th align="center">微信公众号</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center"><a href="https://trtgsjkv6r.feishu.cn/share/base/form/shrcnIt5twSVdLGD52KJBckGCgg"><img src="https://cdn.cinlan.com/harness/readme/community-wecom-survey.png" alt="Cinlan Harness 入群问卷二维码" width="180" height="180"></a></td>
      <td align="center"><img src="https://cdn.cinlan.com/harness/readme/community-wechat-official-account.png" alt="Cinlan Harness 团队微信公众号二维码" width="180" height="180"></td>
    </tr>
  </tbody>
</table>

## 参与贡献

参见 [CONTRIBUTING.md](CONTRIBUTING.zh.md)。

## 开发

请先阅读[开发指南](docs/development.zh.md)与[架构文档](docs/architecture.zh.md)。

`pnpm run dev:web` 会在一个终端里完成构建、启动，并在源码修改时重建 client bundle；`make help` 列出 Web 与 Desktop 对应的 Make target。完整表格见开发指南的「应用命令」一节。

面向 agent：请遵循 [AGENTS.md](AGENTS.md)。

## 引用

```bibtex
@misc{cinlan-harness2026,
  title={Cinlan Harness: Everything is a Plugin},
  author={Cinlan-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/cinlan-ai/cinlan-harness}},
}
```

## 许可证

[MIT](LICENSE)

第三方依赖及其许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
