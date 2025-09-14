const {
  generateWAMessage,
  useMultiFileAuthState,
  default: makeWASocket,
  fetchLatestBaileysVersion,
  delay,
} = require("@whiskeysockets/baileys");
const qrcode = require("qrcode-terminal");

const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ dest: "uploads/" });

let sock;

async function startWhatsApp() {
  const { version } = await fetchLatestBaileysVersion();
  const { state, saveCreds } = await useMultiFileAuthState("auth");

  sock = makeWASocket({
    version,
    auth: state,
    // printQRInTerminal: true, // ❌ JANGAN pakai ini lagi
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      // ✅ Cetak QR manual ke terminal
      qrcode.generate(qr, { small: true });
    }

    if (connection === "close") {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== 403;
      console.log("Connection closed. Reconnecting...", shouldReconnect);
      if (shouldReconnect) startWhatsApp();
      else console.log("Session expired. Delete auth folder to re-auth.");
    }

    if (connection === "open") {
      console.log("✅ WhatsApp connected");
    }
  });

  sock.ev.on("messages.upsert", (m) => {
    console.log("📨 Message received:", JSON.stringify(m, null, 2));
  });
}

startWhatsApp();

function randomDelay(min = 1000, max = 5000) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

app.post("/send-pdf", upload.single("pdf"), async (req, res) => {
  const { phone, message } = req.body;
  const pdfPath = req.file?.path;

  if (!phone || !message || !pdfPath) {
    return res.status(400).json({
      status: "error",
      message: "Phone, message, and PDF are required.",
    });
  }

  const jid = phone.includes("@s.whatsapp.net")
    ? phone
    : phone + "@s.whatsapp.net";

  try {
    // Kirim pesan teks
    await sock.sendMessage(jid, { text: message });
    await delay(randomDelay());

    // Kirim dokumen PDF
    const buffer = fs.readFileSync(pdfPath);
    await sock.sendMessage(jid, {
      document: buffer,
      mimetype: "application/pdf",
      fileName: "tiket.pdf",
    });

    // Hapus file setelah terkirim
    fs.unlinkSync(pdfPath);

    res.json({ status: "success", message: "PDF sent successfully." });
  } catch (error) {
    console.error("Send error:", error);
    res.status(500).json({
      status: "error",
      message: "Failed to send PDF.",
      detail: error.message,
    });
  }
});

app.listen(3000, () =>
  console.log("📡 Baileys server running on http://localhost:3000")
);
