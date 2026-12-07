---
description: "Reader for OpenSSH client configuration files: concrete Host aliases, their resolved options, and the directories to watch."
kind: "library"
---

# @cinlan/clh-ssh-config

English | [中文](README.zh.md)

## Summary

Use this package to read a user's OpenSSH client configuration the way a settings surface needs it: the concrete `Host` aliases the file and its Include files declare, each with the `HostName`, `User`, `Port`, and `ProxyJump` OpenSSH would apply to it, and the directories whose entries can change that list. The reader parses files only: it evaluates no `Match exec` and contacts no destination. [environment-ssh-config](../../experimental/environment-ssh-config/README.md) and [cinlan-mcp-ssh](../../cinlan/cinlan-mcp-ssh/README.md) share it, so both read one configuration the same way.

## Use this package

`discoverSshHosts(file, { optional, directories })` returns the hosts in declaration order. Wildcard patterns and negated names declare no host. For each option, the first value obtained from a matching `Host` block wins, as OpenSSH applies them. Discovery follows top-level `Include` directives and those under exactly `Host *`; relative Include paths resolve from the user's `.ssh` directory. Include matches are read in sorted order, and cycles fail.

`optional: true` treats an absent file as declaring no hosts, as OpenSSH does for the default user configuration; otherwise an absent file fails. `directories` receives every existing directory whose entries can change the result, so a caller can watch them and read again after a change.

## Known Limitations and Deferred Work

- **Conditional Includes other than exactly `Host *` are not followed** — an alias defined only inside a conditional Include stays undiscovered.
- **`Match` blocks set no options** — options inside a `Match` block are ignored, so an alias's shown options are those of its `Host` blocks alone.
- **Watching is the caller's** — the reader reports directories and reads again when asked; it keeps no file watcher.
