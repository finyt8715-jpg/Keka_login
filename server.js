require("dotenv").config();

const http = require("http");
const fs = require("fs");
const path = require("path");
const { MongoClient } = require("mongodb");

const port = Number(process.env.PORT || 3000);
const mongoUri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DATABASE || "keka_login";
const collectionName = process.env.MONGODB_COLLECTION || "login_entries";
const redirectUrl = process.env.REDIRECT_URL || "/?saved=1";
const publicFiles = {
  "/": "page.html",
  "/page.html": "page.html",
  "/scripts.js": "scripts.js",
  "/styles.css": "styles.css",
};

if (!mongoUri) {
  console.error("MONGODB_URI is required. Copy .env.example to .env and add your Atlas URI.");
  process.exit(1);
}

const mongoClient = new MongoClient(mongoUri);

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, { "Content-Type": "application/json" });
  response.end(JSON.stringify(payload));
}

function parseForm(body) {
  const form = new URLSearchParams(body);
  return {
    username: (form.get("UserName") || "").trim(),
    gameName: (form.get("GameName") || "").trim(),
  };
}

async function handleLogin(request, response) {
  let body = "";

  request.on("data", (chunk) => {
    body += chunk;
    if (body.length > 100_000) {
      request.destroy();
    }
  });

  request.on("end", async () => {
    const { username, gameName } = parseForm(body);

    if (!username || !gameName || username.length > 80 || gameName.length > 80) {
      sendJson(response, 400, {
        error: "Username and game name are required and must be 80 characters or fewer.",
      });
      return;
    }

    try {
      const collection = mongoClient.db(databaseName).collection(collectionName);
      await collection.insertOne({
        username,
        gameName,
        createdAt: new Date(),
      });
      response.writeHead(303, { Location: redirectUrl });
      response.end();
    } catch (error) {
      console.error("MongoDB insert failed:", error);
      sendJson(response, 500, { error: "Unable to save the login details." });
    }
  });
}

function serveStatic(request, response) {
  const requestPath = new URL(request.url, `http://${request.headers.host}`).pathname;
  const fileName = publicFiles[requestPath];

  if (!fileName) {
    response.writeHead(404);
    response.end("Not found");
    return;
  }

  fs.readFile(path.join(__dirname, fileName), (error, data) => {
    if (error) {
      console.error(`Unable to serve ${fileName}:`, error);
      response.writeHead(500);
      response.end("Unable to load the page.");
      return;
    }

    const contentTypes = {
      ".html": "text/html; charset=utf-8",
      ".js": "application/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
    };
    response.writeHead(200, {
      "Content-Type": contentTypes[path.extname(fileName)] || "application/octet-stream",
    });
    response.end(data);
  });
}

const server = http.createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/api/login") {
    await handleLogin(request, response);
    return;
  }

  if (request.method === "GET") {
    serveStatic(request, response);
    return;
  }

  response.writeHead(405);
  response.end("Method not allowed");
});

async function start() {
  await mongoClient.connect();
  server.listen(port, () => {
    console.log(`Server listening on http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error("Unable to start the server:", error);
  process.exit(1);
});
