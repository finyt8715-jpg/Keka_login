require("dotenv").config();

const { MongoClient } = require("mongodb");

const mongoUri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DATABASE || "keka_login";
const collectionName = process.env.MONGODB_COLLECTION || "login_entries";
const redirectUrl = process.env.REDIRECT_URL || "/?saved=1";

let mongoClient;

function sendJson(response, statusCode, payload) {
  response.status(statusCode).json(payload);
}

function parseForm(body) {
  const form =
    typeof body === "string"
      ? new URLSearchParams(body)
      : new Map(Object.entries(body || {}));

  return {
    username: String(form.get("UserName") || "").trim(),
    gameName: String(form.get("GameName") || "").trim(),
  };
}

async function getMongoClient() {
  if (!mongoUri) {
    throw new Error("MONGODB_URI is required");
  }

  if (!mongoClient) {
    mongoClient = new MongoClient(mongoUri);
  }

  await mongoClient.connect();
  return mongoClient;
}

module.exports = async function login(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { error: "Method not allowed." });
    return;
  }

  const body = request.body;

  if (
    typeof body === "string" &&
    body.length > 100_000
  ) {
    sendJson(response, 413, { error: "Request body is too large." });
    return;
  }

  const { username, gameName } = parseForm(body);

  if (!username || !gameName || username.length > 80 || gameName.length > 80) {
    sendJson(response, 400, {
      error: "Username and game name are required and must be 80 characters or fewer.",
    });
    return;
  }

  try {
    const client = await getMongoClient();
    await client
      .db(databaseName)
      .collection(collectionName)
      .insertOne({ username, gameName, createdAt: new Date() });

    response.status(303);
    response.setHeader("Location", redirectUrl);
    response.end();
  } catch (error) {
    console.error("MongoDB insert failed:", error);
    sendJson(response, 500, { error: "Unable to save the login details." });
  }
};
