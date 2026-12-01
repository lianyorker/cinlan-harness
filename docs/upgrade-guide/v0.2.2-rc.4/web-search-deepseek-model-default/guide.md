---
kind: upgrade-guide
description: "The shipped composition no longer fixes a search provider, so web search in a conversation on a Cinlan model runs legacy Messages search instead of the Cinlan Search API."
---

# Search on Cinlan models defaults to legacy Messages search

English | [中文](guide.zh.md)

## Change

Previously, the shared base composition set `web.searchProvider` to `cinlan-search-api`, so every search was one Cinlan Search API request. Now the base sets no `searchProvider`, and `dsh-web` selects per model provider route. A search made for a model request on the `cinlan-official` or `cinlan-account` route runs the `cinlan-official` search provider: an auxiliary Messages request to `web-search-cinlan`'s endpoint, which has no per-search charge and is billed as model tokens, and which appends a `web/cinlan-search-llm-request` event to the Session log. A search on any other route, or outside a model request, still runs `cinlan-search-api`.

The Messages search endpoint does not follow the model provider's base URL: it is `web-search-cinlan.baseURL`, else `$DEEPSEEK_SEARCH_BASE_URL`, else `https://api.cinlan.com/anthropic/v1`, and outside an account conversation it receives the key under `web-search-cinlan.apiKeyEnv` (`DEEPSEEK_API_KEY` by default). A deployment whose Cinlan model provider points at a gateway therefore sends that key to the official endpoint and its searches fail until step 2 or 3 is applied.

The Web search provider menu on the Web search and fetch settings page gains **Automatic**, which is the selection when none is stored. A composition or profile that sets `web.searchProvider` itself, and `CLH_WEB_SEARCH_PROVIDER`, see no change. Fetch still defaults to `http`.

## Migration

1. To accept the new default, change nothing. Confirm: the Web search provider menu shows Automatic, and a search in a conversation on a Cinlan model appends a `web/cinlan-search-llm-request` event.
2. To keep the Cinlan Search API for every model, select Cinlan Search API in that menu and save, or set `searchProvider: cinlan-search-api` beside `fetchProvider: http` in the `config` of the `@cinlan/clh-web` row. Confirm: the menu shows Cinlan Search API, and a search appends no `web/cinlan-search-llm-request` event.
3. To use Messages search through a gateway, select Cinlan server-side search in that menu and save the gateway's Anthropic-compatible base, which ends before `/messages`, as its Base URL, or set `web-search-cinlan.baseURL`; then select Automatic again if other models should keep the Search API. Confirm: a search on a Cinlan model returns results, and its `web/cinlan-search-llm-request` event names the gateway endpoint.
