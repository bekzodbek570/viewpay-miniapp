
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

import vibeChatHandler from "./api/vibe-chat.js";
import meHandler from "./api/me.js";
import hikoyalarHandler from "./api/stories.js";

const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Telegram foydalanuvchisini tekshirish
app.post("/api/me", meHandler);

// Vibe chat API
app.post("/api/vibe-chat", vibeChatHandler);

// Hikoyalar API
app.post("/api/hikoyalar", hikoyalarHandler);
app.post("/api/stories", hikoyalarHandler);

// Bosh sahifa
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// Statik fayllar
app.use(express.static(__dirname));

const PORT = process.env.PORT || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log("Vibe.uz server running on port " + PORT);
});
