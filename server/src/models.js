import mongoose from "mongoose";

const { Schema, model } = mongoose;

const userSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, unique: true, lowercase: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["fan", "admin"], default: "fan" },
  pushSubscriptions: [Schema.Types.Mixed],
  virtualPoints: { type: Number, default: 0 }
}, { timestamps: true });

const matchSchema = new Schema({
  _id: { type: String, default: () => new mongoose.Types.ObjectId().toString() },
  title: String,
  teamA: String,
  teamB: String,
  status: { type: String, default: "live" },
  innings: { type: Number, default: 1 },
  runs: { type: Number, default: 0 },
  wickets: { type: Number, default: 0 },
  legalBalls: { type: Number, default: 0 },
  seq: { type: Number, default: 0 },
  currentOver: { type: Number, default: 0 },
  lastSummaryAt: { type: Number, default: 0 },
  inningsSummaries: {
  type: [Schema.Types.Mixed],
  default: []
},
completedInnings: {
  type: [Number],
  default: []
}
}, { timestamps: true });

const ballSchema = new Schema({
  matchId: String,
  seq: Number,
  innings: Number,
  over: Number,
  ballInOver: Number,
  batter: String,
  bowler: String,
  runs: Number,
  extras: Number,
  extraType: String,
  wicket: Boolean,
  legal: Boolean,
  description: String,
  createdAt: { type: Date, default: Date.now }
}, { timestamps: false });

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

const predictionSchema = new Schema({
  matchId: String,
  userId: Schema.Types.ObjectId,
  innings: Number,
  over: Number,
  bucket: String,
  points: { type: Number, default: 0 },
  scored: { type: Boolean, default: false }
}, { timestamps: true });

predictionSchema.index(
  { matchId: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);

const chatSchema = new Schema({
  matchId: String,
  userId: Schema.Types.ObjectId,
  userName: String,
  text: String,
  isEdited: { type: Boolean, default: false }
}, { timestamps: true });

const commentarySchema = new Schema({
  matchId: String,
  seq: Number,
  text: String
}, { timestamps: true });
commentarySchema.index(
  { matchId: 1, seq: 1 },
  { unique: true }
);
const quizSchema = new Schema({
  date: { type: String, unique: true },
  questions: [{
    question: String,
    options: [String],
    correctIndex: Number,
    explanation: String
  }]
}, { timestamps: true });

const quizAttemptSchema = new Schema({
  quizId: Schema.Types.ObjectId,
  userId: Schema.Types.ObjectId,
  score: Number,
  answers: [Number]
}, { timestamps: true });

// A user can attempt a particular quiz only once.
quizAttemptSchema.index(
  { quizId: 1, userId: 1 },
  { unique: true }
);

const pushSubscriptionSchema = new Schema({
  userId: Schema.Types.ObjectId,
  matchId: String,
  subscription: Schema.Types.Mixed
}, { timestamps: true });
pushSubscriptionSchema.index(
  { userId: 1, matchId: 1 },
  { unique: true }
);
const leaseSchema = new Schema({
  key: { type: String, unique: true },
  owner: String,
  expiresAt: Date
});

const User = model("User", userSchema);
const Match = model("Match", matchSchema);
const Ball = model("Ball", ballSchema);
const Prediction = model("Prediction", predictionSchema);
const Chat = model("Chat", chatSchema);
const Commentary = model("Commentary", commentarySchema);
const Quiz = model("Quiz", quizSchema);
const QuizAttempt = model("QuizAttempt", quizAttemptSchema);
const PushSubscription = model("PushSubscription", pushSubscriptionSchema);
const Lease = model("Lease", leaseSchema);

export {
  User,
  Match,
  Ball,
  Prediction,
  Chat,
  Commentary,
  Quiz,
  QuizAttempt,
  PushSubscription,
  Lease
};
