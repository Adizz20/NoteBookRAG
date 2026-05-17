import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');
import dotenv from 'dotenv';
import { Document } from '@langchain/core/documents';

function chunkText(text, chunkSize = 600, overlap = 100) {
  const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
  const chunks = [];
  let current = "";
  let overlapBuffer = "";

  for (const sentence of sentences) {
    if ((current + sentence).length > chunkSize && current.length > 0) {
      chunks.push((overlapBuffer + current).trim());
      overlapBuffer = current.slice(-overlap);
      current = sentence;
    } else {
      current += " " + sentence;
    }
  }
  if (current.trim()) chunks.push((overlapBuffer + current).trim());
  return chunks.filter(c => c.length > 30);
}
import { pipeline } from '@huggingface/transformers';
import fs from 'fs';

// Local Embedding Class using @huggingface/transformers
class LocalEmbeddings {
  constructor() {
    this.pipe = null;
  }
  async initialize() {
    if (!this.pipe) {
      this.pipe = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
    }
  }
  async embedDocuments(texts) {
    await this.initialize();
    const result = [];
    for (const text of texts) {
      const output = await this.pipe(text, { pooling: 'mean', normalize: true });
      result.push(Array.from(output.data));
    }
    return result;
  }
  async embedQuery(text) {
    await this.initialize();
    const output = await this.pipe(text, { pooling: 'mean', normalize: true });
    return Array.from(output.data);
  }
}

function cosineSimilarity(vecA, vecB) {
  let dotProduct = 0.0, normA = 0.0, normB = 0.0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] ** 2;
    normB += vecB[i] ** 2;
  }
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

class CustomMemoryVectorStore {
  constructor(embeddings) {
    this.embeddings = embeddings;
    this.docs = [];
  }
  async addDocuments(documents) {
    const texts = documents.map(d => d.pageContent);
    const vectors = await this.embeddings.embedDocuments(texts);
    for (let i = 0; i < documents.length; i++) {
      this.docs.push({ doc: documents[i], vector: vectors[i] });
    }
  }
  static async fromDocuments(docs, embeddings) {
    const store = new CustomMemoryVectorStore(embeddings);
    await store.addDocuments(docs);
    return store;
  }
  asRetriever({ k = 4 } = {}) {
    return {
      invoke: async (query) => {
        const queryVector = await this.embeddings.embedQuery(query);
        const scoredDocs = this.docs.map(item => ({
          doc: item.doc,
          score: cosineSimilarity(queryVector, item.vector)
        }));
        scoredDocs.sort((a, b) => b.score - a.score);
        return scoredDocs.slice(0, k).map(item => item.doc);
      }
    };
  }
}

dotenv.config();

console.log("--- API KEY CHECK ---");
console.log("HUGGINGFACE_API_KEY:", process.env.HUGGINGFACE_API_KEY ? "Found" : "MISSING");
console.log("OPENROUTER_API_KEY:", process.env.OPENROUTER_API_KEY ? "Found" : "MISSING");
console.log("----------------------");

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ dest: 'uploads/' });

// Initialize local embeddings (no API key needed!)
const embeddings = new LocalEmbeddings();

let vectorStore = null;
let documentMetadata = null;

// ── CRAG Helper Functions ──

/**
 * Asks the LLM to evaluate whether retrieved context is sufficient
 * to answer the user's question. Returns "Correct", "Incorrect", or "Ambiguous".
 */
async function evaluateRetrieval(contextStr, query) {
  const evalMessages = [
    {
      role: "system",
      content: "You are an evaluator for a Retrieval-Augmented Generation system. Your job is to assess whether the provided document context contains sufficient and relevant information to answer the user's question. Reply strictly with one word: 'Correct', 'Incorrect', or 'Ambiguous'."
    },
    {
      role: "user",
      content: `Context:\n${contextStr}\n\nQuestion: ${query}`
    }
  ];

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.MODEL_ID || "openrouter/free",
        messages: evalMessages,
        temperature: 0.1
      })
    });

    const data = await response.json();
    if (data.choices?.[0]?.message) {
      const reply = data.choices[0].message.content.trim().toLowerCase();
      if (reply.includes("correct") && !reply.includes("incorrect")) return "Correct";
      if (reply.includes("incorrect")) return "Incorrect";
    }
  } catch (err) {
    console.warn("CRAG evaluation failed, defaulting to Ambiguous:", err.message);
  }

  return "Ambiguous";
}

/**
 * Searches Wikipedia for the given query and returns formatted context + chunks.
 * Returns null if no results found.
 */
async function searchWikipedia(query) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&utf8=&format=json`;
  const response = await fetch(url);
  const data = await response.json();

  if (data.query?.search?.length > 0) {
    const results = data.query.search.slice(0, 3);
    return {
      context: results.map(r => r.title + " - " + r.snippet.replace(/<[^>]+>/g, '')).join("\n\n"),
      chunks: results.map(r => "[Wikipedia] " + r.title + ": " + r.snippet.replace(/<[^>]+>/g, ''))
    };
  }

  return null;
}

app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "No file uploaded" });

    // 1. Extract Text
    let text = "";
    if (req.file.mimetype === 'application/pdf') {
      const dataBuffer = fs.readFileSync(req.file.path);
      const pdfData = await pdfParse(dataBuffer);
      text = pdfData.text;
    } else {
      text = fs.readFileSync(req.file.path, 'utf8');
    }

    if (!text || text.trim().length < 50) {
      return res.status(400).json({ error: "Document appears empty or too short." });
    }

    // 2. Chunking
    const chunks = chunkText(text, 600, 100);
    const docs = chunks.map(c => new Document({ pageContent: c }));

    // 3. Embed & Index into Vector Store
    // Free up previous store
    vectorStore = await CustomMemoryVectorStore.fromDocuments(docs, embeddings);

    documentMetadata = {
      name: req.file.originalname,
      charCount: text.length,
      chunkCount: docs.length
    };

    // Cleanup uploaded file
    fs.unlinkSync(req.file.path);

    res.json({ success: true, metadata: documentMetadata });
  } catch (error) {
    console.error("Upload error:", error);
    res.status(500).json({ error: error.message || "Failed to process document." });
  }
});

app.post('/api/chat', async (req, res) => {
  try {
    const { query, history } = req.body;

    if (!vectorStore) {
      return res.status(400).json({ error: "No document indexed yet. Please upload a document first." });
    }

    // 1. Retrieve chunks from vector store
    const retriever = vectorStore.asRetriever({ k: 4 });
    const retrievedDocs = await retriever.invoke(query);
    let contextStr = retrievedDocs.map(d => d.pageContent).join("\n\n");
    let chunks = retrievedDocs.map(d => d.pageContent);

    // 2. CRAG: Evaluate retrieval quality
    let webSearchUsed = false;
    const evaluation = await evaluateRetrieval(contextStr, query);
    console.log(`CRAG evaluation: "${evaluation}" for query: "${query}"`);

    // 3. Fallback to Wikipedia if context is insufficient
    if (evaluation !== "Correct") {
      try {
        const wikiResults = await searchWikipedia(query);
        if (wikiResults) {
          webSearchUsed = true;
          if (evaluation === "Incorrect") {
            // Context is wrong — replace entirely with Wikipedia
            contextStr = "Wikipedia Results:\n" + wikiResults.context;
            chunks = wikiResults.chunks;
          } else {
            // Ambiguous — augment existing context with Wikipedia
            contextStr += "\n\nWikipedia Results:\n" + wikiResults.context;
            chunks = [...chunks, ...wikiResults.chunks];
          }
        }
      } catch (err) {
        console.warn("Wikipedia fallback failed:", err.message);
      }
    }

    // 4. Generate final answer with (potentially augmented) context
    const systemPrompt = `You are a document assistant. Answer questions ONLY using the provided context (which may include web search results if local documents were insufficient). 
If the answer isn't in the context, say "I couldn't find that in the context."
Be precise, helpful, and concise. Do not use outside knowledge.`;

    const messages = [
      { role: "system", content: systemPrompt },
      ...history,
      { role: "user", content: `Context:\n\n${contextStr}\n\n---\nQuestion: ${query}` }
    ];

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:3000",
        "X-Title": "NotebookRAG"
      },
      body: JSON.stringify({
        model: process.env.MODEL_ID || "openrouter/free",
        messages
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("OpenRouter Error Response:", errorText);
      throw new Error(`OpenRouter error: ${response.status} ${errorText}`);
    }

    const data = await response.json();
    if (data.error) throw new Error(data.error.message);

    res.json({
      answer: data.choices[0].message.content,
      chunks: chunks,
      webSearchUsed: webSearchUsed
    });

  } catch (error) {
    console.error("Chat error:", error);
    res.status(500).json({ error: error.message || "Failed to generate answer." });
  }
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Serve static frontend files in production
app.use(express.static(path.join(__dirname, '../dist')));

// Catch-all route to serve the frontend for any non-API request
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) return next();
  res.sendFile(path.join(__dirname, '../dist/index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
