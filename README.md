# PBL Learning Assistant

A RAG-based (Retrieval-Augmented Generation) intelligent tutor for **Cloud Computing**, **Deep Learning**, and **Information Retrieval**. Upload your lecture notes or textbooks, ask questions, and get context-aware answers powered by Google Gemini.

---

## What It Does

Most AI chatbots answer from general training data alone. This app lets you feed it your own documents — PDFs or text files — so it can answer questions *grounded in your specific material*. It's built on a pattern called **RAG**:

1. **Retrieve** — find the most relevant passages from your uploaded documents
2. **Augment** — attach those passages to the question as context
3. **Generate** — let the LLM produce an answer informed by both context and its own knowledge

The result: answers that cite your actual lecture notes, not just generic internet knowledge.

---

## Features

- Upload multiple PDF or TXT documents at once
- Documents are split into chunks, embedded, and stored in a local in-memory vector index
- Each question is semantically matched against the index to retrieve the top 3 most relevant chunks
- Automatically classifies each query into a domain: Cloud Computing, Deep Learning, Information Retrieval, or General
- Answers are formatted in Markdown and always include a suggested mini project idea
- Source attribution — each response shows which file(s) the answer came from
- Chat history within the session; clear-chat button to start fresh
- Live ingestion status in the sidebar with per-file loading indicators
- Detailed server-side logging of every step in the pipeline

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 6, Tailwind CSS 4, Framer Motion |
| Backend | Node.js, Express 4, TypeScript |
| AI | Google Gemini 2.5 Flash (chat + classification), Gemini Embedding 2 Preview |
| PDF parsing | pdf-parse v2 |
| Vector search | Custom cosine similarity (in-memory) |
| Runtime | tsx (dev), Node.js ESM |

---

## Project Structure

```
Chatbot-PBL/
├── server.ts          # Express backend — ingest + chat API + Vite dev middleware
├── src/
│   ├── App.tsx        # React UI — chat interface, file upload, sidebar
│   ├── main.tsx       # React entry point
│   └── index.css      # Tailwind CSS import
├── index.html         # SPA HTML shell
├── vite.config.ts     # Vite config (React + Tailwind plugins)
├── tsconfig.json      # TypeScript config
├── package.json       # Dependencies and scripts
└── .env               # API key (not committed)
```

---

## How the RAG Pipeline Works

### Step 1 — Document Ingestion (`POST /api/ingest`)

When you upload a file, the server:

1. **Extracts text** — PDFs are parsed with `pdf-parse`; plain text files are read as UTF-8
2. **Chunks the text** — the full document is split into ~500-word windows. Chunks shorter than 50 characters are discarded as noise
3. **Embeds each chunk** — every chunk is sent to the `gemini-embedding-2-preview` model, which returns a high-dimensional vector (a list of floating-point numbers) that encodes the semantic meaning of that chunk
4. **Stores in the vector index** — the vector is added to an in-memory `VectorIndex` alongside metadata (chunk text, source filename)

After ingestion, the knowledge base is ready to answer questions grounded in those documents.

### Step 2 — Query Classification (`POST /api/chat`, step 1/3)

When you send a message, the server first asks Gemini to classify the question into one of four domains:

- **Cloud Computing** — scalability, containers, microservices, cloud providers, etc.
- **Deep Learning** — neural networks, CNNs, transformers, training, etc.
- **Information Retrieval** — TF-IDF, BM25, search engines, RAG, embeddings, etc.
- **General** — anything else

This label is shown as a coloured badge on the response in the UI.

### Step 3 — Semantic Retrieval (step 2/3)

The user's question is itself embedded using `gemini-embedding-2-preview`. The resulting query vector is compared against every stored chunk vector using **cosine similarity**:

```
similarity = (A · B) / (||A|| × ||B||)
```

A score of 1.0 means the vectors point in the same direction (identical meaning); 0 means orthogonal (unrelated). The top 3 highest-scoring chunks are retrieved and used as context.

### Step 4 — Grounded Generation (step 3/3)

A structured prompt is assembled and sent to `gemini-2.5-flash`:

```
You are a Project-Based Learning Assistant.
Domain: <classified domain>

Context from documents:
<top 3 retrieved chunks>

User Query: <original question>

Instructions:
- Use the provided context to answer if relevant.
- If the context doesn't contain the answer, use general knowledge but say so.
- Explain concepts simply.
- Provide a mini project idea related to the topic.
- Format your response in Markdown.
```

The full prompt (including retrieved context) is printed to the server console on every request so you can inspect exactly what the model receives.

---

## Setup

### Prerequisites

- Node.js 18+ (or Bun 1.x)
- A [Google AI Studio](https://aistudio.google.com/) API key with access to Gemini models

### 1. Install dependencies

```bash
npm install
# or
bun install
```

### 2. Create a `.env` file in the project root

```
GEMINI_API_KEY=your_api_key_here
```

### 3. Start the development server

```bash
npm run dev
# or
bun run dev
```

The app runs at **http://localhost:3000**. The same Express process serves both the API and the React frontend via Vite's dev middleware (hot-reload included).

### 4. Build for production

```bash
npm run build
NODE_ENV=production tsx server.ts
```

---

## Usage

1. Open **http://localhost:3000**
2. Click **Upload Docs** (top right) or the drop zone in the sidebar
3. Select one or more PDF or TXT files — they appear in the sidebar immediately with a spinner while being processed
4. Once the spinner clears and files show a green checkmark, the knowledge base is ready
5. Type a question in the input box and press **Enter** (or **Shift+Enter** for a new line)
6. The response will show:
   - A coloured domain badge (Cloud / DL / IR / General)
   - A Markdown-formatted answer grounded in your documents
   - Source badges showing which file(s) the context came from
7. You can upload more documents at any time by clicking **Add more documents** below the file list
8. Click **Clear** in the header to reset the chat (documents remain indexed)

---

## API Reference

### `POST /api/ingest`

Upload one or more documents to build the knowledge base.

**Request:** `multipart/form-data`

| Field | Type | Description |
|---|---|---|
| `files` | File[] | PDF or plain-text files (max 20 MB each) |

**Response:**
```json
{ "message": "Ingestion complete", "count": 42 }
```

`count` is the total number of chunks now in the index across all uploaded documents.

---

### `POST /api/chat`

Ask a question. Retrieves context from the knowledge base and generates an answer.

**Request:** `application/json`
```json
{ "message": "What is TF-IDF?" }
```

**Response:**
```json
{
  "answer": "TF-IDF stands for...\n\n### Mini Project Idea...",
  "domain": "Information Retrieval",
  "sources": ["lecture3.pdf"]
}
```

| Field | Description |
|---|---|
| `answer` | Markdown-formatted response from Gemini |
| `domain` | Classified subject area |
| `sources` | Filenames of documents that contributed context |

---

## Server Logs

Every ingest and chat request produces detailed logs explaining each step. This is useful for understanding what the pipeline is doing and for debugging.

**Ingestion:**
```
📂 [INGEST] Received 1 file(s) for ingestion.

  ▶ Processing: "lecture3.pdf" (243.5 KB, type: application/pdf)
    [1/3] Extracting text from PDF...
    ✔ Extracted 8432 words of text.
    [2/3] Split into 17 chunks of ~500 words each.
    [3/3] Embedding each chunk with Gemini and storing in vector index...
    ✔ Stored 17 embedded chunks from "lecture3.pdf".

✅ [INGEST] Done. Knowledge base now has 17 total chunks across all documents.
```

**Chat:**
```
💬 [CHAT] New message received: "What is TF-IDF?"

  [Step 1/3] Classifying query domain...
  ✔ Domain classified as: "Information Retrieval"

  [Step 2/3] Retrieving relevant context from 17 indexed chunks...
  ✔ Found 3 relevant chunk(s) from: [lecture3.pdf]

  [Step 3/3] Sending prompt to Gemini 2.5 Flash...

  ┌─── PROMPT SENT TO MODEL ────────────────────────────────────────────────
  │   You are a Project-Based Learning Assistant.
  │   Domain: Information Retrieval
  │   ...
  └───────────────────────────────────────────────────────────────────────

  ✔ Response received (1842 characters).

✅ [CHAT] Sending response to client. Domain: "Information Retrieval", Sources: [lecture3.pdf]
```

---

## Limitations

- **In-memory only** — the vector index and all document chunks are stored in RAM. Restarting the server clears everything; you will need to re-upload documents.
- **No authentication** — there is no user login or session isolation. All uploaded documents are shared within the same server process.
- **Simple chunking** — documents are split by word count, not by semantic boundaries. A chunk may start or end mid-sentence.
- **No chunk overlap** — adjacent chunks do not share content, so context that falls on a boundary may be split across two chunks.
- **Sequential embedding** — chunks are embedded one at a time; large documents will take longer to ingest.
- **20 MB file limit** per upload.

---

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start development server (tsx + Vite HMR) |
| `npm run build` | Build frontend for production |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Type-check without emitting files |
| `npm run clean` | Delete the `dist/` folder |
