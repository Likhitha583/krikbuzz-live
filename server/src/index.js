import "dotenv/config";
import dns from "node:dns";
import http from "http";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import routes from "./routes.js";
import {setupRealtime} from "./realtime.js";
import {simulateOne,acquireSimulatorLease, ensureDemo} from "./simulator.js";
dns.setServers(["8.8.8.8", "8.8.4.4"]);
const app=express();
const allowedOrigins = (
  process.env.CLIENT_ORIGIN || "http://localhost:5173"
)
  .split(",")
  .map(origin => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    callback(new Error("Origin not allowed by CORS"));
  }
}));app.use(express.json({limit:"1mb"}));
app.use("/api",routes);
app.use((err,req,res,next)=>{console.error(err);res.status(500).json({error:"Internal server error"})});
const server=http.createServer(app);
const port=Number(process.env.PORT||4000);
await mongoose.connect(
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/krikbuzz_live"
);
await ensureDemo();
console.log("Permanent demo match initialized.");
await setupRealtime(server);
server.listen(port,()=>console.log(`Krikbuzz API listening on ${port}`));
setInterval(async () => {
  try {
    if (await acquireSimulatorLease()) {
      await simulateOne("demo");
    }
  } catch (error) {
    console.error("Simulator:", error.message);
  }
}, 3000);