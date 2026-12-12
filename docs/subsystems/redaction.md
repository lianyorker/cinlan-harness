# Outbound request redaction

English | [中文](redaction.zh.md)

One Host service rewrites the text that leaves for a model provider and records each rewritten request. It adds no prompt section, tool schema, or tool.

## Service and settings

[`clh-cinlan-redaction`](../../packages/cinlan/cinlan-redaction/README.md) owns `ctx.redaction`, the `redaction` Remote namespace, the rule engine, and the files under `$CLH_HOME/redaction`. The settings are the volatile fields of its `Config`: two master switches, a switch per personal-data kind, keywords, custom rules, the allow list, and the action of each kind. The service reads the settings in force at each request, so an edit holds for the next request. Redaction acts only while a master switch is on or a keyword or custom rule is named.

## Request rewriting and reply restoration

The service registers one `llm/stream` listener while redaction is enabled. For a request that holds at least one value, the listener writes the request record to the Session log and hands a rewritten copy to `next(replacement)`: the model runtime sends that copy under the call it prepared for the request it received, with one exact-model resolution per request. Every other `llm/stream` listener and the Session log keep the request as written. A value of a kind whose action is `block` refuses the request; the action `warn` sends the request as written and records the value. A rule set the engine cannot use, an engine failure, or a record that cannot enter the Session log refuses the request as well.

The reply is restored while it streams: a placeholder in the model's text, reasoning, or tool-call arguments becomes its value again. The settings, the preview, and the request records are read and written through the `redaction` Remote namespace.

The settings and record types are documented with the service methods in the package README.

<!-- BEGIN GENERATED cordis-surface (gen-cordis-catalog.ts) — do not edit between markers -->
<!-- END GENERATED cordis-surface -->
