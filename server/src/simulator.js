import { randomUUID } from "node:crypto";
import {Match,Ball,Prediction,User,Lease,PushSubscription,Commentary} from "./models.js";
import { broadcast } from "./realtime.js";
import webpush from "web-push";
import { generateText, ballCommentary } from "./ai.js";
const pick = a => a[Math.floor(Math.random() * a.length)];
const LEASE_KEY = "demo-simulator";
const LEASE_DURATION = 15000;
// Unique owner for this particular server process.
const simulatorOwner = `${process.env.INSTANCE_ID || "instance"}-${randomUUID()}`;
const AI_COMMENTARY_COOLDOWN = 30 * 1000;
const lastAICommentaryAt = new Map();

function shouldGenerateAICommentary(matchId, ball, match) {
  const batterRuns = ball.runs - (ball.extras || 0);

const isImportantEvent =
  ball.wicket ||
  batterRuns === 4 ||
  batterRuns === 6 ||
  (match.legalBalls > 0 && match.legalBalls % 6 === 0);
  if (!isImportantEvent) return false;

  const now = Date.now();
  const lastGenerated = lastAICommentaryAt.get(matchId) || 0;

  if (now - lastGenerated < AI_COMMENTARY_COOLDOWN) {
    return false;
  }

  lastAICommentaryAt.set(matchId, now);
  return true;
}
async function publishBallCommentary(ball, match, useAI) {
  try {
    const text =
      ball.wicket
        ? `WICKET! ${ball.description}`
        : `${ball.description}. Score: ${match.runs}/${match.wickets}.`;
    const saved = await Commentary.findOneAndUpdate(
  {matchId: String(match._id),
    seq: ball.seq},{$setOnInsert: { text }},
  {
    upsert: true,
    new: true
  });
    await broadcast(String(match._id), {
      type: "commentary",
      seq: ball.seq,
      text: saved.text
    });

    if (!useAI) return;

    try {
      const aiText = await ballCommentary(ball, match);

      if (!aiText) return;

      saved.text = aiText;
      await saved.save();

      await broadcast(String(match._id), {
        type: "commentary",
        seq: ball.seq,
        text: aiText
      });

    } catch (error) {
      console.error("AI commentary error:", error.message);
    }

  } catch (error) {
    console.error("Commentary publishing error:", error.message);
  }
}
// Prevent two simulator calls running simultaneously in this process.
let simulationInProgress = false;
function getFallbackHighlights(balls, inningsRuns, inningsWickets) {
  const legalBalls = balls.filter(ball => ball.legal).length;
  const fours = balls.filter(
  ball => ball.runs - (ball.extras || 0) === 4
).length;

const sixes = balls.filter(
  ball => ball.runs - (ball.extras || 0) === 6
).length;
  const overTotals = {};
  for (const ball of balls) {
    const over = ball.over;
    overTotals[over] = (overTotals[over] || 0) + ball.runs;
  }
  const highestOver = Object.entries(overTotals)
    .sort((a, b) => b[1] - a[1])[0];
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  return [
    `The innings ended at ${inningsRuns}/${inningsWickets} in ${overs} overs.`,
    `The innings featured ${fours} fours and ${sixes} sixes.`,
    highestOver
      ? `Over ${Number(highestOver[0])} was the highest-scoring over with ${highestOver[1]} runs.`
      : `A total of ${balls.length} deliveries were recorded in the innings.`
  ];
}

async function createInningsHighlights(match, innings) {
  const existing = (match.inningsSummaries || []).find(
    item => item.innings === innings
  );

  if (existing?.highlights?.length === 3) {
    return existing.highlights;
  }

  const balls = await Ball.find({
    matchId: String(match._id),
    innings
  }).sort({ seq: 1 }).lean();

  // Always return local highlights immediately.
  const fallback = getFallbackHighlights(
    balls,
    match.runs,
    match.wickets
  );

  return fallback;
}

async function generateAIInningsHighlights(matchId, innings, cycle) {
  try {
    const match = await Match.findById(matchId);
    if (!match) return;

    const balls = await Ball.find({
      matchId: String(matchId),
      innings
    }).sort({ seq: 1 }).lean();

    const compactFacts = {
      innings,
      score: `${match.inningsSummaries.find(
        item => item.innings === innings
      )?.runs ?? 0}/${match.inningsSummaries.find(
        item => item.innings === innings
      )?.wickets ?? 0}`,
      totalBalls: balls.length,
      boundaries: balls.filter(
        b => b.runs - (b.extras || 0) === 4
      ).length,
      sixes: balls.filter(
        b => b.runs - (b.extras || 0) === 6
      ).length,
      wickets: balls.filter(b => b.wicket).length
    };

    const response = await generateText(
      `Create exactly 3 concise cricket innings highlights.
Use ONLY these verified facts. Do not invent players or events.
Return exactly 3 separate lines, without an introduction.

Facts: ${JSON.stringify(compactFacts)}`
    );

    const highlights = String(response || "")
      .split("\n")
      .map(line => line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim())
      .filter(Boolean);

    if (highlights.length !== 3) return;

    const latest = await Match.findById(matchId);
    if (!latest) return;

    const summary = latest.inningsSummaries.find(
      item => item.innings === innings
    );

    if (!summary) return;

    summary.highlights = highlights;
    await latest.save();

    await broadcast(String(matchId), {
      type: "innings-summary",
      innings,
      cycle,
      highlights
    });
  } catch (error) {
    console.warn("AI innings highlights unavailable:", error.message);
  }
}

async function completeInnings(match) {
  const innings = match.innings || 1;

  if ((match.completedInnings || []).includes(innings)) {
    return;
  }

  const highlights = await createInningsHighlights(match, innings);

  match.completedInnings = [
    ...(match.completedInnings || []),
    innings
  ];

  match.inningsSummaries = [
    ...(match.inningsSummaries || []).filter(
      item => item.innings !== innings
    ),
    {
      innings,
      cycle: Math.ceil(innings / 2),
      highlights,
      runs: match.runs,
      wickets: match.wickets,
      legalBalls: match.legalBalls,
      completedAt: new Date()
    }
  ];

  const cycle = Math.ceil(innings / 2);
  const isSecondInnings = innings % 2 === 0;

  // Keep the completed innings history and start the next innings.
  match.innings = innings + 1;
  match.runs = 0;
  match.wickets = 0;
  match.legalBalls = 0;
  match.currentOver = 0;
  match.status = "live";

  await match.save();

  await broadcast(String(match._id), {
    type: "innings-summary",
    innings,
    cycle,
    highlights
  });

  // Notify clients when both innings of a cycle are complete.
  if (isSecondInnings) {
    await broadcast(String(match._id), {
      type: "match-cycle-completed",
      cycle,
      status: "completed"
    });
  }

  // Start the next innings without changing the match ID or sequence.
  await broadcast(String(match._id), {
    type: "innings-start",
    innings: match.innings,
    cycle: Math.ceil(match.innings / 2),
    runs: 0,
    wickets: 0,
    legalBalls: 0
  });
  void generateAIInningsHighlights(
  String(match._id),
  innings,
  cycle
);
}

// Reserve a sequence number safely, even if Match.seq is behind Ball.seq.
async function reserveSequence(matchId) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const match = await Match.findById(matchId);

    if (!match) {
      throw new Error("Match not found while reserving sequence");
    }

    const latestBall = await Ball.findOne({
      matchId: String(matchId)
    })
      .sort({ seq: -1 })
      .select("seq")
      .lean();

    const currentSeq = Number(match.seq || 0);
    const latestBallSeq = Number(latestBall?.seq || 0);

    const nextSeq = Math.max(currentSeq, latestBallSeq) + 1;

    // Compare-and-set: only one caller can update this version.
    const updated = await Match.findOneAndUpdate(
      {
        _id: matchId,
        seq: currentSeq
      },
      {
        $set: { seq: nextSeq }
      },
      { new: true }
    );

    if (updated) {
      return updated;
    }
  }

  throw new Error("Could not reserve a unique ball sequence");
}

export async function simulateOne(id = "demo") {
  if (simulationInProgress) {
    return null;
  }

  simulationInProgress = true;

  try {
    
    const initialMatch = await Match.findById(id);

if (!initialMatch) return null;

if (initialMatch.status === "completed") {
  return null;
}
    // Atomically reserve a unique sequence number.
    let match = await reserveSequence(initialMatch._id);

    const legal = Math.random() > 0.08;
    const extraType = legal ? null : pick(["wide", "no-ball"]);
    const runs = pick([0, 0, 1, 1, 2, 2, 3, 4, 4, 6]);
    const wicket = legal && Math.random() < 0.035;
    const seq = match.seq;
    const over = Math.floor(match.legalBalls / 6) + 1;
    const ballInOver = (match.legalBalls % 6) + 1;

    const description = wicket
      ? "Wicket!"
      : extraType
        ? `${extraType} called`
        : `${runs} run${runs === 1 ? "" : "s"}`;

    const b = await Ball.create({
      matchId: String(match._id),
      seq,
      innings: match.innings,
      over,
      ballInOver,
      batter: pick(["A. Opener", "B. Striker", "C. Anchor"]),
      bowler: pick(["J. Pace", "R. Spinner"]),
      runs: runs + (extraType ? 1 : 0),
      extras: extraType ? 1 : 0,
      extraType,
      wicket,
      legal,
      description
    });

    // Update match statistics atomically.
    await Match.updateOne(
      { _id: match._id },
      {
        $inc: {
          runs: b.runs,
          wickets: wicket ? 1 : 0,
          legalBalls: legal ? 1 : 0
        },
        $set: {
          currentOver: Math.floor(
            (match.legalBalls + (legal ? 1 : 0)) / 6
          ) + 1
        }
      }
    );
   // Get the latest match data for broadcasting and summaries.
    match = await Match.findById(match._id);
    const event = {
  type: "ball",
  ...b.toObject(),
  score: {
    innings: match.innings,
    runs: match.runs,
    wickets: match.wickets,
    legalBalls: match.legalBalls,
    seq: match.seq
  }
};
    await broadcast(String(match._id), event);
    const useAI = shouldGenerateAICommentary(
  String(match._id),
  b,
  match
);
void publishBallCommentary(b, match, useAI);
    if (wicket) {
      await sendWicketPush(String(match._id), match);
    }

    // Score predictions when an over is completed.
    if (match.legalBalls > 0 && match.legalBalls % 6 === 0) {
      const overRuns = await Ball.aggregate([
        {
          $match: {
            matchId: String(match._id),
            innings: match.innings,
            over
          }
        },
        {
          $group: {
            _id: null,
            runs: { $sum: "$runs" }
          }
        }
      ]).then(x => x[0]?.runs || 0);

      const correct =
        overRuns <= 5 ? "0-5" :
        overRuns <= 10 ? "6-10" : "11+";

      const preds = await Prediction.find({
        matchId: String(match._id),
        innings: match.innings,
        over,
        scored: false
      });

      for (const p of preds) {
        p.points =
          p.bucket === correct
            ? 10
            : Math.abs(
                ["0-5", "6-10", "11+"].indexOf(p.bucket) -
                ["0-5", "6-10", "11+"].indexOf(correct)
              ) === 1
              ? 3
              : 0;

        p.scored = true;

        await p.save();

        await User.updateOne(
          { _id: p.userId },
          { $inc: { virtualPoints: p.points } }
        );
      }
    }
     
const maxOvers = 20;

// Check whether the chasing team has passed the first innings total.
let chaseTargetReached = false;
if (match.innings % 2 === 0) {
  const firstInningsNumber = match.innings - 1;
  const firstInningsResult = await Ball.aggregate([
    {
      $match: {
        matchId: String(match._id),
        innings: firstInningsNumber
      }
    },
    {
      $group: {
        _id: null,
        totalRuns: { $sum: "$runs" }
      }
    }
  ]);

  const firstInningsRuns = firstInningsResult[0]?.totalRuns || 0;

  chaseTargetReached = match.runs > firstInningsRuns;
}
const inningsEnded =
  match.wickets >= 10 ||
  match.legalBalls >= maxOvers * 6 ||
  chaseTargetReached;

if (inningsEnded) {
  await completeInnings(match);
}     
    return b;

  } finally {
    simulationInProgress = false;
  }
}

async function sendWicketPush(matchId, match) {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;

  if (!publicKey || !privateKey || !subject) {
    console.error(
      "Wicket push skipped: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY or VAPID_SUBJECT is missing."
    );
    return;
  }

  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);

    const subs = await PushSubscription.find({ matchId });

    console.log(
      `Wicket push: found ${subs.length} subscriptions for match ${matchId}`
    );

    if (!subs.length) {
      console.warn("No push subscriptions found for this match.");
      return;
    }

    const results = await Promise.allSettled(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification(
            s.subscription,
            JSON.stringify({
              title: "Wicket! - Krikbuzz Live 🏏",
              body: `A wicket has fallen in ${match.teamA} vs ${match.teamB}.`,
              url: "/"
            })
          );

          console.log("Wicket notification delivered:", s.userId);
        } catch (error) {
          console.error(
            "Push delivery failed:",
            error.statusCode,
            error.message
          );

          // Remove expired or invalid subscriptions.
          if (error.statusCode === 404 || error.statusCode === 410) {
            await PushSubscription.deleteOne({ _id: s._id });
            console.log("Removed expired push subscription:", s._id);
          }

          throw error;
        }
      })
    );

    const successful = results.filter(
      result => result.status === "fulfilled"
    ).length;

    console.log(
      `Wicket push results: ${successful}/${subs.length} successful`
    );

  } catch (error) {
    console.error("Wicket notification error:", error.message);
  }
}
export async function ensureDemo() {
  let m = await Match.findById("demo").catch(() => null);

  if (!m) {
    m = await Match.create({
      _id: "demo",
      title: "Krikbuzz Live Demo",
      teamA: "India",
      teamB: "Australia",
      status: "live",
      innings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      seq: 0,
      currentOver: 0,
      inningsSummaries: [],
      completedInnings: []
    });
  } else {
  if (
    (m.completedInnings || []).includes(m.innings) &&
    (m.inningsSummaries || []).some(
      item => item.innings === m.innings
    )
  ) {
    m.innings += 1;
    m.runs = 0;
    m.wickets = 0;
    m.legalBalls = 0;
    m.currentOver = 0;
  }

  m.status = "live";
  await m.save();
}

  return m;
}

export async function acquireSimulatorLease() {
  const now = new Date();
  const expiresAt = new Date(Date.now() + LEASE_DURATION);

  try {
    // Renew our own lease or acquire an expired lease.
    let lease = await Lease.findOneAndUpdate(
      {
        key: LEASE_KEY,
        $or: [
          { expiresAt: { $lte: now } },
          { owner: simulatorOwner }
        ]
      },
      {
        $set: {
          owner: simulatorOwner,
          expiresAt
        }
      },
      {
        new: true
      }
    );

    if (lease) {
      return true;
    }

    // Create the lease if it does not exist.
    try {
      await Lease.create({
        key: LEASE_KEY,
        owner: simulatorOwner,
        expiresAt
      });

      return true;
    } catch (error) {
      // Another server may have created it simultaneously.
      if (error.code !== 11000) {
        throw error;
      }
    }

    // Retry acquisition after a competing insert.
    lease = await Lease.findOneAndUpdate(
      {
        key: LEASE_KEY,
        $or: [
          { expiresAt: { $lte: new Date() } },
          { owner: simulatorOwner }
        ]
      },
      {
        $set: {
          owner: simulatorOwner,
          expiresAt: new Date(Date.now() + LEASE_DURATION)
        }
      },
      { new: true }
    );

    return Boolean(lease);

  } catch (error) {
    console.error("Simulator lease error:", error.message);
    return false;
  }
}
