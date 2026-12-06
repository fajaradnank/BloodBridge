require("dotenv").config();

const express = require("express");
const cors = require("cors");

const matchDonors = require("./api/match-donors");

const app = express();

app.use(cors());
app.use(express.json());

app.post("/api/match-donors", matchDonors);

const PORT = 5000;

app.listen(PORT, () => {
  console.log(`BloodBridge backend running on http://localhost:${PORT}`);
});