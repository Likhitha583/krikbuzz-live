import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import webpush from "web-push";
import {User,Match,Ball,Prediction,Chat,Commentary,Quiz,QuizAttempt,PushSubscription} from "./models.js";
import {generateText,phraseGroundedAnswer,moderateChatMessage} from "./ai.js";
import {broadcast} from "./realtime.js";
import quizBank from "./quizBank.js";

// Always use Indian Standard Time for daily quizzes.
function getIndiaDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);

  const get = (type) =>
    parts.find((part) => part.type === type)?.value;

  return `${get("year")}-${get("month")}-${get("day")}`;
}

function getIndiaWeekday() {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    weekday: "short"
  }).format(new Date());
}

function shuffle(array) {
  return [...array].sort(() => Math.random() - 0.5);
}

// Select questions while avoiding recently used bank questions.
async function getBankQuestions() {
  const recentDates = [];

  for (let i = 0; i < 7; i++) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    recentDates.push(getIndiaDate(date));
  }

  const recentQuizzes = await Quiz.find({
    date: { $in: recentDates }
  }).select("questions.question");

  const usedQuestions = new Set(
    recentQuizzes.flatMap((quiz) =>
      quiz.questions.map((q) =>
        String(q.question).trim().toLowerCase()
      )
    )
  );

  let available = quizBank.filter(
    (q) => !usedQuestions.has(q.question.trim().toLowerCase())
  );

  // Allow rotation if the unused bank is too small.
  if (available.length < 5) {
    available = quizBank;
  }

  return shuffle(available).slice(0, 5);
}

// Validate AI-generated questions before saving them.
function validateQuestions(questions) {
  if (!Array.isArray(questions) || questions.length !== 5) {
    return false;
  }

  return questions.every((q) =>
    typeof q.question === "string" &&
    q.question.trim().length > 10 &&
    Array.isArray(q.options) &&
    q.options.length === 4 &&
    q.options.every(
      (option) =>
        typeof option === "string" && option.trim().length > 0
    ) &&
    new Set(q.options.map((o) => o.trim().toLowerCase())).size === 4 &&
    Number.isInteger(q.correctIndex) &&
    q.correctIndex >= 0 &&
    q.correctIndex <= 3 &&
    typeof q.explanation === "string" &&
    q.explanation.trim().length > 0
  );
}

async function generateDailyQuestions() {
  const prompt = `
Generate exactly 5 fresh cricket quiz questions.

Requirements:
- Questions must be factually correct.
- Cover different cricket topics: rules, formats, history,
  tactics, fielding, bowling and batting.
- Avoid current player statistics and time-sensitive facts.
- Each question must have exactly 4 distinct options.
- Only one option must be correct.
- correctIndex must be a zero-based integer from 0 to 3.
- Include a short explanation.

Return ONLY valid JSON in this exact format:
{
  "questions": [
    {
      "question": "Question text",
      "options": ["A", "B", "C", "D"],
      "correctIndex": 0,
      "explanation": "Explanation"
    }
  ]
}
`;

  const response = await generateText(prompt);

  const raw = typeof response === "string"
    ? response
    : response?.text || response?.content || "";

  const cleaned = String(raw)
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();

  const parsed = JSON.parse(cleaned);
  const questions = parsed.questions;

  if (!validateQuestions(questions)) {
    throw new Error("AI returned invalid quiz questions");
  }

  return questions;
}

// Return the existing daily quiz or create it once.
async function getOrCreateDailyQuiz() {
  const date = getIndiaDate();

  let quiz = await Quiz.findOne({ date });
  if (quiz) return quiz;

  let questions;
  const weekday = getIndiaWeekday();
  const isWeekday = ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(weekday);

  if (isWeekday) {
    try {
      console.log("Generating today's cricket quiz using AI...");
      questions = await generateDailyQuestions();
      console.log("AI quiz generated successfully.");
    } catch (error) {
      console.error("AI quiz generation failed:", error.message);
    }
  }

  // Weekend or AI failure: use stored question bank.
  if (!questions) {
    console.log("Using stored cricket question bank.");
    questions = await getBankQuestions();
  }

  try {
    quiz = await Quiz.create({ date, questions });
    return quiz;
  } catch (error) {
    // Another request or server instance may have created today's quiz.
    if (error.code === 11000) {
      return await Quiz.findOne({ date });
    }

    throw error;
  }
}
const router=express.Router();
// On-demand AI commentary protection and cache
const tokenFor=u=>jwt.sign({id:u._id,role:u.role,name:u.name},process.env.JWT_SECRET,{expiresIn:"7d"});
const auth=async(req,res,next)=>{try{const t=req.headers.authorization?.split(" ")[1];if(!t)return res.status(401).json({error:"Authentication required"});req.user=jwt.verify(t,process.env.JWT_SECRET);next()}catch{return res.status(401).json({error:"Invalid or expired token"})}};
const admin = async (req, res, next) => {
  try {
    const user = await User.findById(req.user.id).select("role");

    if (!user || user.role !== "admin") {
      return res.status(403).json({
        error: "Admin access required"
      });
    }
    req.user.role = user.role;
    next();
  } catch (error) {
    console.error("Admin authorization error:", error.message);
    res.status(500).json({
      error: "Unable to verify admin permissions"
    });
  }
};
const chatLimiter=rateLimit({windowMs:10000,limit:5,standardHeaders:true,legacyHeaders:false,message:{error:"Chat rate limit: maximum 5 messages per 10 seconds"}});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many login attempts. Try again later." }
});

const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many signup attempts. Try again later." }
});
const buckets=["0-5","6-10","11+"];
function bucketFor(n){return n<=5?"0-5":n<=10?"6-10":"11+"}
function adjacent(a,b){return Math.abs(buckets.indexOf(a)-buckets.indexOf(b))===1}
router.get("/health",(_,res)=>res.json({status:"ok"}));
router.post("/auth/signup", signupLimiter, async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = req.body.password;
    const name = String(req.body.name || "").trim();

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" ||
      password.length < 8 ||
      password.length > 128 ||
      !name ||
      name.length > 50
    ) {
      return res.status(400).json({
        error: "Enter a valid email, name and password (8–128 characters)."
      });
    }

    const exists = await User.findOne({ email });

    if (exists) {
      return res.status(409).json({
        error: "Email already registered"
      });
    }

    const role =
      (process.env.BOOTSTRAP_ADMIN_EMAIL || "").trim().toLowerCase() === email
        ? "admin"
        : "fan";

    const u = await User.create({
      email,
      name,
      passwordHash: await bcrypt.hash(password, 12),
      role
    });

    res.status(201).json({
      token: tokenFor(u),
      user: {
        id: u._id,
        email: u.email,
        name: u.name,
        role: u.role
      }
    });

  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        error: "Email already registered"
      });
    }

    console.error("Signup error:", error.message);
    res.status(500).json({ error: "Signup failed" });
  }
});
router.post("/auth/login", loginLimiter, async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = req.body.password;

    if (!email || typeof password !== "string") {
      return res.status(400).json({
        error: "Email and password are required."
      });
    }

    const u = await User.findOne({ email });

    if (!u || !await bcrypt.compare(password, u.passwordHash)) {
      return res.status(401).json({
        error: "Invalid email or password"
      });
    }

    res.json({
      token: tokenFor(u),
      user: {
        id: u._id,
        email: u.email,
        name: u.name,
        role: u.role
      }
    });

  } catch (error) {
    console.error("Login error:", error.message);
    res.status(500).json({ error: "Login failed" });
  }
});
router.get("/me",auth,async(req,res)=>{const u=await User.findById(req.user.id).select("name email role virtualPoints");res.json(u)});
router.get("/matches", async (_, res) => {
  try {
    const matches = await Match.find().lean();

    // Always show the permanent demo match first.
    matches.sort((a, b) => {
      if (a._id === "demo") return -1;
      if (b._id === "demo") return 1;
      return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    });

    res.json(matches);
  } catch (error) {
    console.error("Fetch matches error:", error);
    res.status(500).json({ error: "Unable to fetch matches" });
  }
});// ADMIN: Start a fresh India vs Australia match

router.get("/matches/:id",async(req,res)=>{const m=await Match.findOne({$or:[{_id:req.params.id},{_id:{$exists:false},title:req.params.id}]}).catch(()=>null)||await Match.findOne({title:req.params.id});if(!m)return res.status(404).json({error:"Match not found"});res.json(m)});
router.get("/matches/:id/balls",async(req,res)=>{const since=Math.max(0,Number(req.query.since||0));res.json({balls:await Ball.find({matchId:req.params.id,seq:{$gt:since}}).sort({seq:1}).lean()})});
router.post("/matches/:id/predictions",auth,async(req,res)=>{const {innings,over,bucket}=req.body;if(!Number.isInteger(innings)||!Number.isInteger(over)||!buckets.includes(bucket))return res.status(400).json({error:"Invalid prediction"});const m=await Match.findOne({_id:req.params.id}).catch(()=>null)||await Match.findOne({title:req.params.id});if(!m)return res.status(404).json({error:"Match not found"});
if (
  m.innings !== innings ||
  over !== (m.currentOver || 0) + 1 ||
  m.status !== "live"
) {
  return res.status(409).json({
    error: "Prediction window is locked or invalid."
  });
}try{const p=await Prediction.create({matchId:String(m._id),userId:req.user.id,innings,over,bucket});res.status(201).json(p)}catch{return res.status(409).json({error:"One prediction per over is allowed"})}});
router.get("/matches/:id/leaderboard",async(req,res)=>{const rows=await Prediction.aggregate([{$match:{matchId:req.params.id}},{$group:{_id:"$userId",points:{$sum:"$points"},predictions:{$sum:1}}},{$sort:{points:-1}},{$limit:50},{$lookup:{from:"users",localField:"_id",foreignField:"_id",as:"user"}},{$unwind:"$user"},{$project:{name:"$user.name",points:1,predictions:1}}]);res.json(rows)});

router.get("/admin/matches/:id/predictions", auth, admin, async (req, res) => {
  try {
    const predictions = await Prediction.aggregate([
      {
        $match: { matchId: req.params.id }
      },
      {
        $sort: { innings: 1, over: 1, createdAt: -1 }
      },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user"
        }
      },
      {
        $unwind: {
          path: "$user",
          preserveNullAndEmptyArrays: true
        }
      },
      {
        $lookup: {
          from: "balls",
          let: {
            matchId: "$matchId",
            innings: "$innings",
            over: "$over"
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$matchId", "$$matchId"] },
                    { $eq: ["$innings", "$$innings"] },
                    { $eq: ["$over", "$$over"] }
                  ]
                }
              }
            },
            {
              $group: {
                _id: null,
                actualRuns: { $sum: "$runs" }
              }
            }
          ],
          as: "overResult"
        }
      },
      {
        $project: {
          _id: 1,
          innings: 1,
          over: 1,
          bucket: 1,
          points: 1,
          scored: 1,
          createdAt: 1,
          userName: "$user.name",
          actualRuns: {
            $ifNull: [
              { $arrayElemAt: ["$overResult.actualRuns", 0] },
              null
            ]
          }
        }
      }
    ]);

    const enrichedPredictions = predictions.map(p => {
      let actualBucket = null;
      let resultStatus = "pending";

      if (p.scored) {
        if (p.actualRuns !== null) {
          actualBucket =
            p.actualRuns <= 5 ? "0-5" :
            p.actualRuns <= 10 ? "6-10" : "11+";
        }

        resultStatus =
          p.points === 10 ? "correct" :
          p.points === 3 ? "partial" :
          "incorrect";
      }

      return {
        ...p,
        actualBucket,
        resultStatus
      };
    });

    const totalPoints = enrichedPredictions.reduce(
      (sum, p) => sum + (p.points || 0),
      0
    );

    const correct = enrichedPredictions.filter(
      p => p.resultStatus === "correct"
    ).length;

    const partial = enrichedPredictions.filter(
      p => p.resultStatus === "partial"
    ).length;

    const incorrect = enrichedPredictions.filter(
      p => p.resultStatus === "incorrect"
    ).length;

    const pending = enrichedPredictions.filter(
      p => p.resultStatus === "pending"
    ).length;

    res.json({
      totalPredictions: enrichedPredictions.length,
      totalPointsAwarded: totalPoints,
      correct,
      partial,
      incorrect,
      pending,
      predictions: enrichedPredictions
    });

  } catch (error) {
    console.error("Admin predictions error:", error);
    res.status(500).json({
      error: "Unable to load predictions"
    });
  }
});

router.post("/matches/:id/chat", auth, chatLimiter, async (req, res) => {
  try {
    const text = String(req.body.text || "").trim();

    if (!text || text.length > 500) {
      return res.status(400).json({
        error: "Message must be 1–500 characters"
      });
    }

    // AI-powered chat moderation.
    let moderation;

    try {
      moderation = await moderateChatMessage(text);
    } catch (error) {
      console.error("Chat moderation unavailable:", error.message);

      return res.status(503).json({
        error: "Chat moderation is temporarily unavailable. Please try again."
      });
    }

    if (!moderation.allowed) {
      return res.status(422).json({
        error: "Message blocked by AI chat moderation",
        reason: moderation.reason
      });
    }

    const u = await User.findById(req.user.id);

    const c = await Chat.create({
      matchId: req.params.id,
      userId: u._id,
      userName: u.name,
      text
    });

    const event = {
      type: "chat",
      message: {
        id: c._id,
        userId: c.userId,
        userName: c.userName,
        text: c.text,
        createdAt: c.createdAt
      }
    };

    await broadcast(req.params.id, event);

    res.status(201).json(event.message);

  } catch (error) {
    console.error("Chat route error:", error.message);

    res.status(500).json({
      error: "Unable to send chat message"
    });
  }
});

router.patch("/matches/:id/chat/:messageId", auth,  chatLimiter, async (req, res) => {
  try {
    const text = String(req.body.text || "").trim();

    if (!text || text.length > 500) {
      return res.status(400).json({
        error: "Message must be 1–500 characters"
      });
    }
let moderation;

try {
  moderation = await moderateChatMessage(text);
} catch (error) {
  console.error("Edit moderation unavailable:", error.message);

  return res.status(503).json({
    error: "Chat moderation is temporarily unavailable."
  });
}

if (!moderation.allowed) {
  return res.status(422).json({
    error: "Message blocked by AI chat moderation",
    reason: moderation.reason
  });
}
    const message = await Chat.findOne({
      _id: req.params.messageId,
      matchId: req.params.id,
      userId: req.user.id
    });

    if (!message) {
      return res.status(404).json({
        error: "Message not found or you cannot edit it"
      });
    }

    message.text = text;
    message.isEdited = true;
    await message.save();

    const updatedMessage = {
      id: message._id,
      userId: message.userId,
      userName: message.userName,
      text: message.text,
      isEdited: true,
      createdAt: message.createdAt
    };

    await broadcast(req.params.id, {
      type: "chat-updated",
      message: updatedMessage
    });

    res.json(updatedMessage);
  } catch (error) {
    console.error("Edit chat error:", error);
    res.status(500).json({ error: "Unable to edit message" });
  }
});
router.delete("/matches/:id/chat/:messageId", auth, async (req, res) => {
  try {
    const message = await Chat.findOne({
      _id: req.params.messageId,
      matchId: req.params.id
    });

    if (!message) {
      return res.status(404).json({
        error: "Message not found"
      });
    }

    const isOwner = String(message.userId) === String(req.user.id);
    const isAdmin = req.user.role === "admin";

    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        error: "You can only delete your own messages"
      });
    }

    await Chat.deleteOne({ _id: message._id });

    await broadcast(req.params.id, {
      type: "chat-deleted",
      messageId: String(message._id)
    });

    res.json({ success: true, messageId: String(message._id) });
  } catch (error) {
    console.error("Delete chat error:", error);
    res.status(500).json({ error: "Unable to delete message" });
  }
});

router.delete("/matches/:id/chat", auth, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({
        error: "Only admins can clear the chat"
      });
    }

    await Chat.deleteMany({
      matchId: req.params.id
    });

    await broadcast(req.params.id, {
      type: "chat-cleared"
    });

    res.json({
      success: true,
      message: "Chat cleared for everyone"
    });

  } catch (error) {
    console.error("Clear chat error:", error);
    res.status(500).json({
      error: "Unable to clear chat"
    });
  }
});

router.get("/matches/:id/chat",async(req,res)=>res.json(await Chat.find({matchId:req.params.id}).sort({createdAt:-1}).limit(60).lean().then(a=>a.reverse())));
router.get("/matches/:id/commentary",async(req,res)=>res.json(await Commentary.find({matchId:req.params.id}).sort({seq:-1}).limit(30).lean().then(a=>a.reverse())));

// AI request protection
const aiCommentaryLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many commentary requests. Please wait."
  }
});

const askLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many Ask the Match requests. Please wait."
  }
});

const chatbotLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many chatbot requests. Please wait."
  }
});

const aiCommentaryCache = new Map();
const aiSummaryCache = new Map();

const aiCommentaryInFlight = new Map();
const aiSummaryInFlight = new Map();

const aiCooldowns = new Map();
const summaryCooldowns = new Map();

function userCooldown(map, key, duration) {
  const now = Date.now();
  const nextAllowed = map.get(key) || 0;

  if (nextAllowed > now) {
    return Math.ceil((nextAllowed - now) / 1000);
  }

  map.set(key, now + duration);

  return 0;
}

function trimMap(map, max = 500) {
  while (map.size > max) {
    map.delete(map.keys().next().value);
  }
}

// MANUAL AI COMMENTARY
router.post(
  "/matches/:id/ai-commentary",
  auth,
  aiCommentaryLimiter,
  async (req, res) => {
    try {
      const match =
        await Match.findById(req.params.id).catch(() => null) ||
        await Match.findOne({ title: req.params.id });

      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      const latestBall = await Ball.findOne({
        matchId: String(match._id)
      }).sort({ seq: -1 }).lean();

      if (!latestBall) {
        return res.status(404).json({
          error: "No ball data available."
        });
      }

      const cacheKey = `${match._id}:${latestBall.seq}`;
      const cached = aiCommentaryCache.get(cacheKey);

      if (cached) {
        return res.json({
          commentary: cached,
          cached: true,
          seq: latestBall.seq
        });
      }

      if (aiCommentaryInFlight.has(cacheKey)) {
        const commentary = await aiCommentaryInFlight.get(cacheKey);
        return res.json({
          commentary,
          cached: true,
          seq: latestBall.seq
        });
      }

      const wait = userCooldown(
        aiCooldowns,
        `commentary:${req.user.id}`,
        30000
      );

      if (wait) {
        return res.status(429).json({
          error: `Please wait ${wait} seconds before generating new commentary.`,
          retryAfter: wait
        });
      }

      const facts = {
        teamA: match.teamA,
        teamB: match.teamB,
        score: `${match.runs}/${match.wickets}`,
        overs: `${Math.floor(match.legalBalls / 6)}.${match.legalBalls % 6}`,
        innings: latestBall.innings,
        over: latestBall.over,
        ball: latestBall.ballInOver,
        runs: latestBall.runs,
        extras: latestBall.extras,
        extraType: latestBall.extraType,
        wicket: latestBall.wicket,
        description: latestBall.description
      };

      const request = generateText(
        `You are a professional cricket commentator.
Write exactly 1 or 2 energetic sentences about this latest delivery.
Use ONLY the verified facts below. Never invent player names, events, scores or statistics.
Verified match facts: ${JSON.stringify(facts)}`
      );

      aiCommentaryInFlight.set(cacheKey, request);

      try {
        const commentary = await request;
        const result = String(commentary || "")
          .replace(/[<>]/g, "")
          .trim()
          .slice(0, 500);

        if (!result) {
          return res.status(503).json({
            error: "AI returned empty commentary."
          });
        }

        aiCommentaryCache.set(cacheKey, result);
        trimMap(aiCommentaryCache);

        res.json({
          commentary: result,
          cached: false,
          seq: latestBall.seq
        });
      } finally {
        aiCommentaryInFlight.delete(cacheKey);
      }
    } catch (error) {
      console.error("AI commentary error:", error.message);

      res.status(503).json({
        error: "AI commentary is currently unavailable. Please try again later."
      });
    }
  }
);


// USER-REQUESTED AI INNINGS HIGHLIGHTS
// One successful generation per match every five minutes.

router.post("/matches/:id/ai-summary", auth, async (req, res) => {
  try {
    const match = await Match.findById(req.params.id);

    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const innings = Number(req.body.innings || match.innings);

    const savedSummary = (match.inningsSummaries || [])
      .find(item => item.innings === innings);

    if (savedSummary?.highlights?.length === 3) {
      return res.json({
        innings,
        highlights: savedSummary.highlights,
        cached: true
      });
    }

    if (!(match.completedInnings || []).includes(innings)) {
      return res.status(409).json({
        error: "This innings has not been completed yet"
      });
    }

    return res.status(404).json({
      error: "Innings summary not available"
    });

  } catch (error) {
    console.error("AI summary route:", error.message);
    return res.status(500).json({
      error: "Could not retrieve innings summary"
    });
  }
});

// ASK THE MATCH
router.post("/matches/:id/ask",askLimiter,
  async (req, res) => {
    const question = String(req.body.question || "").trim();
    if (!question || question.length > 500) {
      return res.status(400).json({
        error: "Question must be 1–500 characters."
      });
    }
    try {
      const match =
        await Match.findById(req.params.id).catch(() => null) ||
        await Match.findOne({ title: req.params.id });

      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      const [lastBalls, topCommentary] = await Promise.all([
        Ball.find({ matchId: String(match._id) })
          .sort({ seq: -1 })
          .limit(12)
          .lean(),

        Commentary.find({ matchId: String(match._id) })
          .sort({ seq: -1 })
          .limit(3)
          .lean()
      ]);
      const facts = {
        teams: [match.teamA, match.teamB],
        score: `${match.runs}/${match.wickets}`,
        overs: `${Math.floor(match.legalBalls / 6)}.${match.legalBalls % 6}`,
        innings: match.innings,
        runRate: match.legalBalls > 0? Number((match.runs / (match.legalBalls / 6)).toFixed(2)): null,
        lastBalls: lastBalls.reverse().map(ball => ({
  over: ball.over,
  ball: ball.ballInOver,
  batter: ball.batter,
  bowler: ball.bowler,
  runs: ball.runs,
  extras: ball.extras,
  wicket: ball.wicket,
  description: ball.description
})),
        recentCommentary: topCommentary.reverse().map(c => c.text)
      };

      const answer = await phraseGroundedAnswer(question, facts);

      res.json({ answer });
    } catch (error) {
      console.error("Ask the Match error:", error.message);

      res.status(503).json({
        error: "Match assistant is temporarily unavailable. Please try again."
      });
    }
  }
);
// GENERAL CRICKET CHATBOT
router.post(
  "/chatbot",
  chatbotLimiter,
  async (req, res) => {
    const question = String(req.body.question || "").trim();

    if (!question || question.length > 500) {
      return res.status(400).json({
        error: "Question must be 1–500 characters."
      });
    }

    try {
      const answer = await generateText(
        `You are Krikbuzz, a helpful cricket explainer.
Be concise, accurate and friendly.
Distinguish general cricket knowledge from live match facts.
For live facts, tell the user to select a match and use Ask the Match.
Question: ${question}`
      );

      res.json({ answer });
    } catch (error) {
      console.error("Cricket chatbot error:", error.message);

      res.status(503).json({
        error: "AI chatbot is temporarily unavailable. Please try again."
      });
    }
  }
);
router.post("/matches/:id/simulate", auth, admin, async (req, res) => {
  return res.status(403).json({
    error: "Manual simulation is disabled. The live simulator runs automatically."
  });
});
router.get("/quizzes/today", async (_, res) => {
  try {
    const quiz = await getOrCreateDailyQuiz();

    res.json({
      _id: quiz._id,
      date: quiz.date,
      questions: quiz.questions.map(({ question, options }) => ({
        question,
        options
      }))
    });
  } catch (error) {
    console.error("Daily quiz error:", error);

    res.status(500).json({
      error: "Unable to load today's quiz"
    });
  }
});
router.get("/admin/quizzes/today", auth, admin, async (req, res) => {
  try {
    const date = getIndiaDate();

    const quiz = await Quiz.findOne({ date }).lean();

    if (!quiz) {
      return res.json({
        quizExists: false,
        date,
        totalQuestions: 0,
        totalAttempts: 0,
        averageScore: 0,
        highestScore: 0,
        perfectScores: 0,
        leaderboard: [],
        questionStats: []
      });
    }

    const attempts = await QuizAttempt.find({
      quizId: quiz._id
    }).sort({ score: -1 }).lean();

    const userIds = attempts.map(a => a.userId);

    const users = await User.find({
      _id: { $in: userIds }
    }).select("name").lean();

    const userMap = new Map(
      users.map(u => [String(u._id), u.name])
    );

    const totalQuestions = quiz.questions.length;
    const maxScore = totalQuestions * 10;

    const totalAttempts = attempts.length;

    const totalScore = attempts.reduce(
      (sum, a) => sum + (a.score || 0), 0
    );

    const questionStats = quiz.questions.map((question, index) => {
      const correctCount = attempts.filter(
        a => Number(a.answers?.[index]) === question.correctIndex
      ).length;

      return {
        question: question.question,
        correctCount,
        incorrectCount: totalAttempts - correctCount,
        accuracy: totalAttempts
          ? Number(((correctCount / totalAttempts) * 100).toFixed(1))
          : 0
      };
    });

    const leaderboard = attempts.map((a, index) => ({
      rank: index + 1,
      userName: userMap.get(String(a.userId)) || "Unknown user",
      score: a.score || 0,
      total: maxScore,
      createdAt: a.createdAt || null
    }));

    res.json({
      quizExists: true,
      date,
      totalQuestions,
      totalAttempts,
      averageScore: totalAttempts
        ? Number((totalScore / totalAttempts).toFixed(1))
        : 0,
      highestScore: attempts.length ? attempts[0].score : 0,
      perfectScores: attempts.filter(a => a.score === maxScore).length,
      leaderboard,
      questionStats
    });

  } catch (error) {
    console.error("Admin quiz analytics error:", error);
    res.status(500).json({
      error: "Unable to load quiz analytics"
    });
  }
});
router.get("/quizzes/:id/my-attempt", auth, async (req, res) => {
  try {
    const attempt = await QuizAttempt.findOne({
      quizId: req.params.id,
      userId: req.user.id
    });

    if (!attempt) {
      return res.json({ attempted: false });
    }

    const quiz = await Quiz.findById(req.params.id);

    res.json({
      attempted: true,
      score: attempt.score,
      total: quiz.questions.length * 10,
      explanations: quiz.questions.map(q => q.explanation)
    });
  } catch (error) {
    res.status(500).json({ error: "Unable to load quiz result" });
  }
});

router.post("/quizzes/:id/attempt", auth, async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id);

    if (!quiz) {
      return res.status(404).json({ error: "Quiz not found" });
    }

    // Check whether this user has already attempted this quiz.
    const existingAttempt = await QuizAttempt.findOne({
      quizId: quiz._id,
      userId: req.user.id
    });

    if (existingAttempt) {
      return res.status(409).json({
        error: "You have already attempted today's quiz.",
        alreadyAttempted: true,
        score: existingAttempt.score
      });
    }

    const answers = req.body.answers;

if (
  !Array.isArray(answers) ||
  answers.length !== quiz.questions.length ||
  answers.some((answer, index) =>
    typeof answer !== "number" ||
    !Number.isInteger(answer) ||
    answer < 0 ||
    answer >= quiz.questions[index].options.length
  )
) {
  return res.status(400).json({
    error: "Please submit valid answers for all questions."
  });
}

    let score = 0;

    quiz.questions.forEach((question, index) => {
      if (answers[index] === question.correctIndex) {
        score += 10;
      }
    });

    const attempt = await QuizAttempt.create({
      quizId: quiz._id,
      userId: req.user.id,
      score,
      answers
    });

    await User.updateOne(
      { _id: req.user.id },
      { $inc: { virtualPoints: score } }
    );

    res.json({
      score,
      total: quiz.questions.length * 10,
      explanations: quiz.questions.map(q => q.explanation),
      attemptId: attempt._id
    });

  } catch (error) {
    // Handle duplicate attempts if a unique database index exists.
    if (error.code === 11000) {
      return res.status(409).json({
        error: "You have already attempted this quiz.",
        alreadyAttempted: true
      });
    }

    console.error("Quiz attempt error:", error);
    res.status(500).json({ error: "Unable to submit quiz" });
  }
});
router.get("/profile/points",auth,async(req,res)=>{const u=await User.findById(req.user.id).select("virtualPoints");res.json({virtualPoints:u.virtualPoints})});
router.post("/push/subscribe", auth, async (req, res) => {
  try {
    const subscription = req.body.subscription;
    const matchId = String(req.body.matchId || "demo");

    if (
      !subscription?.endpoint ||
      typeof subscription.endpoint !== "string" ||
      !subscription.endpoint.startsWith("https://")
    ) {
      return res.status(400).json({
        error: "Valid push subscription required"
      });
    }

    const match = await Match.findById(matchId);

    if (!match) {
      return res.status(404).json({
        error: "Match not found"
      });
    }

    await PushSubscription.updateOne(
      {
        userId: req.user.id,
        matchId
      },
      {
        userId: req.user.id,
        matchId,
        subscription
      },
      { upsert: true }
    );

    const user = await User.findById(req.user.id);

    if (user) {
      user.pushSubscriptions = [
        ...(user.pushSubscriptions || []).filter(
          s => s.endpoint !== subscription.endpoint
        ),
        subscription
      ];

      await user.save();
    }

    res.json({ ok: true });

  } catch (error) {
    console.error("Push subscription error:", error.message);

    res.status(500).json({
      error: "Unable to save push subscription"
    });
  }
});
router.get("/push/public-key",(_,res)=>res.json({publicKey:process.env.VAPID_PUBLIC_KEY||""}));
export default router;
