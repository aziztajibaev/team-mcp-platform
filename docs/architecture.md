# Arxitektura

## Maqsad

Jamoa **hujjatlari va qoidalari** bitta mantiqiy manbada jamlanadi (ingest + indeks), so‘ng **MCP** orqali istalgan **MCP client** ga bir xil interfeys bilan beriladi. Bu loyiha “qanday deploy qilish” emas, **bilim va qoidalar uchun yagona kanonik qatlam** vazifasini bajaradi.

## Oqim

```mermaid
flowchart LR
  subgraph truth [Source_of_truth]
    Docs[Docs_and_rules_md]
  end
  subgraph platform [MCP_layer]
    Ingest[Ingest_and_index]
    Mcp[MCP_server]
  end
  subgraph clients [Any_MCP_client]
    A1[Cursor]
    A2[ChatGPT]
    A3[Boshqa]
  end
  Docs --> Ingest
  Ingest --> Mcp
  Mcp --> A1
  Mcp --> A2
  Mcp --> A3
```

## Komponentlar

- **MCP server** — `tools`, `resources`, `prompts`; transport: Streamable HTTP va stdio.
- **Saqlash** — SQLite (FTS5 matn qidiruvi, observability jadvallari; fayl `DATABASE_URL`).
- **Web** — jamoalar ro‘yxati, manbalar, **Markdown tahrir** (`web_markdown`: hujjat/qoidalar to‘g‘ridan-to‘g‘ri SQLite ga), sinov; agent asosan MCP orqali ulanadi.

## Bir nechta jamoa (bitta loyiha / bitta SQLite)

Jamoalar **`teams`** jadvalida saqlanadi; **`sources`** va ularga bog‘liq **`doc_chunks`** har bir yozuv uchun **`team_id`** bilan bog‘langan. Shuning uchun **bitta MCP HTTP server** va **bitta ma’lumotlar bazasi** ichida ham jamoalar izolyatsiya qilinadi.

**MCP sessiyasi** `initialize` da jamoani aniqlaydi:

- HTTP: URL query **`?team=slug`** (masalan `?team=payments`) yoki header **`X-Team-Slug`**.
- **stdio**: muhit o‘zgaruvchisi **`TEAM_SLUG`** (ixtiyoriy; standart `default`).

Shu sessiyadan keyin barcha tool lar (`search_docs`, `get_doc`, `list_sources`, …) faqat shu jamoaning manba va chunk lariga tegadi.

**Web admin** da jamoa tanlanadi (`x-team-slug` header orqali API ga uzatiladi); yangi jamoa yaratish admin kalit bilan.

**Ixtiyoriy korporativ model:** xavfsizlik yoki hisob-kitobni qat’iy ajratish kerak bo‘lsa, har jamoa uchun **alohida deploy** (alohida `DATABASE_URL` va URL) hanuz ham mumkin — kod ikkala ssenariyni qo‘llab-quvvatlaydi.

## Kengaytirish

- Embedding + vektor qidiruv.
- MCP authorization (remote muhit).
- Session/store — bir nechta HTTP instansiya uchun.
- Jamoalar uchun alohida API kalitlari va audit filtrlari.
