# Cinlan Harness (`clh`)

English | [中文](README.zh.md)

> **This is a fork.** Cinlan Harness is built on the upstream Cinlan Harness
> source tree (`dsh-v0.2.3-alpha.2`) and ships under its own command (`clh`),
> home (`~/.clh`) and desktop identity. Read
> [`docs/dev/项目定调.md`](docs/dev/项目定调.md) before changing anything: it owns
> the product direction, the official-vs-fork split, and the three mount
> channels. The binding discipline is the workspace charter
> `.devin/rules/Cinlan Harness 二开宪章.md`. Every edit to an upstream file must
> be registered in [`docs/dev/upstream-touch-allowlist.txt`](docs/dev/upstream-touch-allowlist.txt)
> and is enforced by `node scripts/cinlan/verify-upstream-untouched.mjs`.
>
> The text below is the upstream README, kept verbatim so upstream merges stay
> readable.

# Cinlan Harness


Cinlan Harness (`clh`) is an open-source agent harness developed by [Cinlan AI](https://cinlan.com).

It is built on an **everything-is-a-plugin** architecture and powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://arxiv.org/abs/2608.25512).

Documentation: [https://cinlan-harness.github.io/cinlan-harness/](https://cinlan-harness.github.io/cinlan-harness/)

## Developer preview

Cinlan Harness is in _developer preview_ and iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

Review the [safety notice](SAFETY.md) before running the project.

## Run

### Run from `npm`

Install `Node.js`, then run:

```sh
npx @cinlan/clh web
```

The command starts the Web UI at `http://127.0.0.1:3080` by default and opens it in the default browser for a local launch. An SSH launch only prints the host URL because the SSH client or editor owns the local forwarded address. Pass `--no-open` to run the server without opening a browser. See [Web UI guide](docs/user/guide/index.md).

### Run from source

To run from a repository checkout:

```sh
git clone https://github.com/cinlan-ai/cinlan-harness.git
cd cinlan-harness
pnpm install
pnpm run build
pnpm clh web
```

`pnpm run build` prepares the repository artifacts. `pnpm clh web` uses those built artifacts without rebuilding.

## Community and support

- Submit feedback or bug reports through [GitHub Discussions](https://github.com/cinlan-ai/cinlan-harness/discussions).
- Add the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic to your plugin repository for discoverability.
- Join <a href="https://discord.gg/4MrtZUhpxg">Cinlan Harness Discord community</a>.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

`pnpm run dev:web` builds, serves, and rebuilds client bundles on source edits in one terminal, and `make help` lists the matching Make targets for Web and Desktop; the guide's application commands section owns the full table.

For agents, follow [AGENTS.md](AGENTS.md).

## Citation

```bibtex
@misc{cinlan-harness2026,
  title={Cinlan Harness: Everything is a Plugin},
  author={Cinlan-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/cinlan-ai/cinlan-harness}},
}
```

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
