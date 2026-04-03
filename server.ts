import "dotenv/config";
import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import multer from "multer";
import { PDFParse } from "pdf-parse";
import { GoogleGenAI } from "@google/genai";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Extend Express Request for Multer
interface MulterRequest extends express.Request {
  files: any;
}

// Simple in-memory vector store (replaces voy-search which has no ESM exports)
interface VectorEntry {
  id: string;
  embeddings: Float32Array;
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

class VectorIndex {
  private entries: VectorEntry[] = [];

  add(id: string, embeddings: Float32Array) {
    this.entries.push({ id, embeddings });
  }

  search(query: Float32Array, k: number): Array<{ id: string }> {
    return this.entries
      .map(e => ({ id: e.id, score: cosineSimilarity(query, e.embeddings) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
  }
}

interface DocumentChunk {
  id: string;
  text: string;
  source: string;
}

let vectorIndex = new VectorIndex();
let chunkMetadata: Record<string, DocumentChunk> = {};
let chunkCounter = 0;

async function startServer() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error("ERROR: GEMINI_API_KEY environment variable is not set.");
    process.exit(1);
  }

  const app = express();
  const PORT = 3000;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB per file
  });

  app.use(express.json({ limit: "1mb" }));

  const ai = new GoogleGenAI({ apiKey });

  // API: Ingest Documents
  app.post("/api/ingest", upload.array("files"), async (req, res) => {
    try {
      const mReq = req as MulterRequest;
      const files = mReq.files;
      if (!files || files.length === 0) {
        return res.status(400).json({ error: "No files uploaded" });
      }

      console.log(`\n📂 [INGEST] Received ${files.length} file(s) for ingestion.`);

      for (const file of files) {
        console.log(`\n  ▶ Processing: "${file.originalname}" (${(file.size / 1024).toFixed(1)} KB, type: ${file.mimetype})`);

        let text = "";
        if (file.mimetype === "application/pdf") {
          console.log(`    [1/3] Extracting text from PDF...`);
          const parser = new PDFParse({ data: file.buffer });
          const result = await parser.getText();
          text = result.text;
        } else {
          console.log(`    [1/3] Reading plain text file...`);
          text = file.buffer.toString("utf-8");
        }
        console.log(`    ✔ Extracted ${text.split(/\s+/).length} words of text.`);

        // Chunking (Simple 500-word chunks)
        const words = text.split(/\s+/);
        const chunkSize = 500;
        const chunks: string[] = [];
        for (let i = 0; i < words.length; i += chunkSize) {
          chunks.push(words.slice(i, i + chunkSize).join(" "));
        }
        console.log(`    [2/3] Split into ${chunks.length} chunks of ~${chunkSize} words each.`);
        console.log(`    [3/3] Embedding each chunk with Gemini and storing in vector index...`);

        // Embed and Store
        let storedCount = 0;
        for (const chunk of chunks) {
          if (chunk.trim().length < 50) continue;

          const result = await ai.models.embedContent({
            model: "gemini-embedding-2-preview",
            contents: [chunk],
          });

          if (result.embeddings && result.embeddings[0]) {
            const id = `chunk-${chunkCounter++}`;
            const embedding = result.embeddings[0].values as number[];

            vectorIndex.add(id, new Float32Array(embedding));
            chunkMetadata[id] = { id, text: chunk, source: file.originalname };
            storedCount++;
          }
        }
        console.log(`    ✔ Stored ${storedCount} embedded chunks from "${file.originalname}".`);
      }

      const totalChunks = Object.keys(chunkMetadata).length;
      console.log(`\n✅ [INGEST] Done. Knowledge base now has ${totalChunks} total chunks across all documents.\n`);
      res.json({ message: "Ingestion complete", count: totalChunks });
    } catch (error: any) {
      console.error("Ingestion Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // API: Chat with RAG
  app.post("/api/chat", async (req, res) => {
    try {
      const { message } = req.body;
      if (!message || typeof message !== "string" || !message.trim()) {
        return res.status(400).json({ error: "Message is required" });
      }

      console.log(`\n💬 [CHAT] New message received: "${message}"`);

      // 1. Classify Query Domain
      // Ask the model to figure out what subject area the question belongs to,
      // so we can label the response accordingly.
      console.log(`\n  [Step 1/3] Classifying query domain...`);
      const classificationResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `Classify the following user query into exactly one of these domains: [Cloud Computing, Deep Learning, Information Retrieval, General].
        Query: "${message}"
        Return only the domain name.`,
      });
      const domain = classificationResponse.text?.trim() || "General";
      console.log(`  ✔ Domain classified as: "${domain}"`);

      // 2. Retrieve Context
      // Convert the user's question into an embedding (a list of numbers that
      // captures its meaning), then find the most similar document chunks we
      // stored during ingestion. This is the "Retrieval" part of RAG.
      let context = "";
      let sources: string[] = [];
      const totalChunks = Object.keys(chunkMetadata).length;

      if (totalChunks > 0) {
        console.log(`\n  [Step 2/3] Retrieving relevant context from ${totalChunks} indexed chunks...`);
        const queryEmbeddingResult = await ai.models.embedContent({
          model: "gemini-embedding-2-preview",
          contents: [message],
        });

        if (queryEmbeddingResult.embeddings && queryEmbeddingResult.embeddings[0]) {
          const queryVec = new Float32Array(queryEmbeddingResult.embeddings[0].values as number[]);
          const neighbors = vectorIndex.search(queryVec, 3);

          const ranked = neighbors
            .filter(n => chunkMetadata[n.id])
            .map(n => ({ text: chunkMetadata[n.id].text, source: chunkMetadata[n.id].source }));

          context = ranked.map(r => r.text).join("\n\n---\n\n");
          sources = Array.from(new Set(ranked.map(r => r.source)));
          console.log(`  ✔ Found ${ranked.length} relevant chunk(s) from: [${sources.join(", ")}]`);
        }
      } else {
        console.log(`\n  [Step 2/3] No documents in knowledge base — skipping retrieval, using model knowledge only.`);
      }

      // 3. Generate Grounded Answer
      // Build the full prompt that will be sent to the AI. It includes:
      //   - A system role description
      //   - The retrieved document snippets (the "Augmented" part of RAG)
      //   - The user's original question
      //   - Instructions on how to respond
      const prompt = `
        You are a Project-Based Learning Assistant.
        Domain: ${domain}

        Context from documents:
        ${context || "No relevant documents found."}

        User Query: ${message}

        Instructions:
        - Use the provided context to answer if relevant.
        - If the context doesn't contain the answer, use your general knowledge but mention it's not in the uploaded documents.
        - Explain concepts simply.
        - Provide a mini project idea related to the topic.
        - Format your response in Markdown.
      `;

      console.log(`\n  [Step 3/3] Sending prompt to Gemini 2.5 Flash...`);
      console.log(`\n  ┌─── PROMPT SENT TO MODEL ${"─".repeat(40)}`);
      console.log(prompt.replace(/^/gm, "  │ "));
      console.log(`  └${"─".repeat(55)}\n`);

      const chatResponse = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: prompt,
      });

      console.log(`  ✔ Response received (${chatResponse.text?.length ?? 0} characters).`);
      console.log(`\n✅ [CHAT] Sending response to client. Domain: "${domain}", Sources: [${sources.join(", ") || "none"}]\n`);

      res.json({ answer: chatResponse.text, domain, sources });
    } catch (error: any) {
      console.error("Chat Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}`);
    console.log(`📚 RAG Pipeline ready — upload documents via the UI to build the knowledge base.\n`);
  });
}

startServer();
