require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { ethers } = require("ethers");
const admin = require("firebase-admin");

const app = express();
app.use(cors());
app.use(express.json());

// Firebase Admin
const serviceAccount = require("./serviceAccount.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

// CONFIG
const provider = new ethers.JsonRpcProvider(process.env.BASE_RPC);
const RECEIVER = process.env.RECEIVER.toLowerCase();
const PREMIUM_PRICE = process.env.PREMIUM_PRICE;

// ================================
// VERIFY TRANSACTION
// ================================

app.post("/verify-payment", async (req, res) => {
  try {
    const { txHash, wallet } = req.body;

    if (!txHash || !wallet)
      return res.status(400).json({ error: "Missing data" });

    // 1️⃣ Check if tx already used
    const usedTx = await db.collection("usedTx").doc(txHash).get();
    if (usedTx.exists)
      return res.status(400).json({ error: "Transaction already used" });

    // 2️⃣ Get transaction
    const tx = await provider.getTransaction(txHash);
    if (!tx)
      return res.status(400).json({ error: "Transaction not found" });

    const receipt = await provider.getTransactionReceipt(txHash);
    if (!receipt || receipt.status !== 1)
      return res.status(400).json({ error: "Transaction failed" });

    // 3️⃣ Verify receiver
    if (tx.to.toLowerCase() !== RECEIVER)
      return res.status(400).json({ error: "Invalid receiver" });

    // 4️⃣ Verify amount
    const amount = ethers.formatEther(tx.value);
    if (parseFloat(amount) < parseFloat(PREMIUM_PRICE))
      return res.status(400).json({ error: "Insufficient payment" });

    // 5️⃣ Add Premium to user
    const userRef = db.collection("users").doc(wallet);
    const snap = await userRef.get();

    if (!snap.exists) {
      await userRef.set({ ocePremium: 1, points: 0 });
    } else {
      const current = snap.data().ocePremium || 0;
      await userRef.update({
        ocePremium: current + 1
      });
    }

    // 6️⃣ Save used tx
    await db.collection("usedTx").doc(txHash).set({
      wallet,
      createdAt: admin.firestore.FieldValue.serverTimestamp()
    });

    res.json({ success: true });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

// ================================

app.listen(process.env.PORT, () => {
  console.log("Server running on port", process.env.PORT);
});
