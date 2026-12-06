const http = require("http");
const fs = require("fs");
const path = require("path");
const geminiHandler = require("./api/gemini");

// Load .env.local or .env in local development if GEMINI_API_KEY is not already set
function loadEnvFile(filename) {
  const filePath = path.join(__dirname, filename);
  if (!fs.existsSync(filePath)) return;
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(".env.local");
loadEnvFile(".env");

const PORT = process.env.PORT || 3000;
const STATIC_FILES = {
  "/robots.txt": { file: "robots.txt", type: "text/plain; charset=utf-8" },
  "/sitemap.xml": { file: "sitemap.xml", type: "application/xml; charset=utf-8" },
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];

  if (urlPath === "/api/gemini") {
    let rawBody = "";
    req.on("data", (chunk) => {
      rawBody += chunk;
      if (rawBody.length > 2 * 1024 * 1024) {
        res.statusCode = 413;
        res.end(JSON.stringify({ error: "Payload too large" }));
        req.destroy();
      }
    });
    req.on("end", () => {
      req.body = rawBody;
      geminiHandler(req, res);
    });
    return;
  }

  const staticEntry = STATIC_FILES[urlPath];
  const targetFile = staticEntry ? staticEntry.file : "index.html";
  const contentType = staticEntry
    ? staticEntry.type
    : "text/html; charset=utf-8";

  const fullPath = path.join(__dirname, targetFile);
  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.statusCode = 500;
      res.end("Error loading file");
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", contentType);
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`QuickPad server running at http://localhost:${PORT}`);
});
