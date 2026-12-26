const quizBank = [
  {
    question: "How many legal deliveries are there in a standard over?",
    options: ["4", "5", "6", "8"],
    correctIndex: 2,
    explanation: "A standard over consists of six legal deliveries."
  },
  {
    question: "What is scoring 100 runs in an innings called?",
    options: ["Half-century", "Century", "Double century", "Maiden"],
    correctIndex: 1,
    explanation: "A century means scoring 100 runs."
  },
  {
    question: "What does LBW stand for?",
    options: [
      "Long Ball Wide",
      "Leg Before Wicket",
      "Last Ball Wicket",
      "Leg Behind Wicket"
    ],
    correctIndex: 1,
    explanation: "LBW stands for Leg Before Wicket."
  },
  {
    question: "How many runs are awarded for a boundary that clears the rope without bouncing?",
    options: ["2", "3", "4", "6"],
    correctIndex: 3,
    explanation: "A ball clearing the boundary without bouncing scores six runs."
  },
  {
    question: "Which player is popularly known as the Master Blaster?",
    options: [
      "MS Dhoni",
      "Sachin Tendulkar",
      "Virat Kohli",
      "Rohit Sharma"
    ],
    correctIndex: 1,
    explanation: "Sachin Tendulkar is popularly known as the Master Blaster."
  },
  {
    question: "What is a duck in cricket?",
    options: [
      "Scoring zero runs",
      "Taking three wickets",
      "Scoring 50 runs",
      "A wide delivery"
    ],
    correctIndex: 0,
    explanation: "A duck means a batter is dismissed without scoring."
  },
  {
    question: "Which format is generally played over 20 overs per side?",
    options: ["Test", "ODI", "T20", "First-class"],
    correctIndex: 2,
    explanation: "A standard T20 international has 20 overs per side."
  },
  {
    question: "What is a hat-trick in cricket?",
    options: [
      "Three consecutive boundaries",
      "Three wickets in consecutive deliveries",
      "Three sixes in an over",
      "Three maiden overs"
    ],
    correctIndex: 1,
    explanation: "A hat-trick is three wickets taken in consecutive deliveries."
  },
  {
    question: "Which country won the first men's Cricket World Cup in 1975?",
    options: ["India", "Australia", "West Indies", "England"],
    correctIndex: 2,
    explanation: "West Indies won the inaugural men's Cricket World Cup."
  },
  {
    question: "What is the maximum number of runs a batter can score by running between the wickets on one delivery without overthrows?",
    options: ["3", "4", "5", "6"],
    correctIndex: 0,
    explanation: "Three runs can be completed by running; boundary and other extras are separate."
  },
  {
    question: "What does a maiden over mean?",
    options: [
      "An over with no legal deliveries",
      "An over in which no runs are charged to the bowler",
      "An over with six wickets",
      "An over with six wides"
    ],
    correctIndex: 1,
    explanation: "A maiden over is one in which the bowler concedes no runs."
  },
  {
    question: "Which fielding position is directly behind the batter on the leg side?",
    options: ["Slip", "Gully", "Fine leg", "Point"],
    correctIndex: 2,
    explanation: "Fine leg is positioned behind the batter on the leg side."
  },
  {
    question: "How many stumps make up a wicket?",
    options: ["2", "3", "4", "6"],
    correctIndex: 1,
    explanation: "A cricket wicket consists of three stumps."
  },
  {
    question: "What is the term for a batter scoring 50 runs?",
    options: ["Century", "Half-century", "Maiden", "Duck"],
    correctIndex: 1,
    explanation: "A half-century means scoring 50 runs."
  },
  {
    question: "Which delivery is called a yorker?",
    options: [
      "A ball pitched near the batter's feet",
      "A ball that bounces twice",
      "A high full toss",
      "A ball outside the pitch"
    ],
    correctIndex: 0,
    explanation: "A yorker is aimed at the batter's feet or the base of the stumps."
  },
  {
    question: "How many players are on the fielding side in a cricket match?",
    options: ["9", "10", "11", "12"],
    correctIndex: 2,
    explanation: "Each team has eleven players."
  },
  {
    question: "What is the name of the area where the bowler delivers the ball?",
    options: ["Boundary", "Pitch", "Dugout", "Pavilion"],
    correctIndex: 1,
    explanation: "The pitch is the central rectangular playing area."
  },
  {
    question: "What happens when a batter hits the ball over the boundary after it has bounced?",
    options: ["2 runs", "3 runs", "4 runs", "6 runs"],
    correctIndex: 2,
    explanation: "A boundary after the ball has bounced scores four runs."
  },
  {
    question: "Which type of bowler primarily uses spin to deceive batters?",
    options: ["Fast bowler", "Spin bowler", "Swing bowler", "Seam bowler"],
    correctIndex: 1,
    explanation: "A spin bowler uses rotation of the ball to deceive the batter."
  },
  {
    question: "What is the name of the official who makes decisions on the field?",
    options: ["Coach", "Umpire", "Selector", "Commentator"],
    correctIndex: 1,
    explanation: "The umpire officiates the match and makes decisions."
  },
  {
    question: "What is a no-ball?",
    options: [
      "A delivery that violates the bowling rules",
      "A delivery that hits the boundary",
      "A delivery that takes a wicket",
      "A delivery that scores no runs"
    ],
    correctIndex: 0,
    explanation: "A no-ball is an illegal delivery under the Laws of Cricket."
  },
  {
    question: "What does DRS stand for in cricket?",
    options: [
      "Decision Review System",
      "Direct Run Scoring",
      "Delivery Rotation System",
      "Dynamic Run Strategy"
    ],
    correctIndex: 0,
    explanation: "DRS stands for Decision Review System."
  },
  {
    question: "Which trophy is contested in Test cricket between Australia and England?",
    options: ["Ranji Trophy", "Ashes", "Asia Cup", "Border Cup"],
    correctIndex: 1,
    explanation: "The Ashes is the historic Test cricket series between Australia and England."
  },
  {
    question: "What is the term for a bowler dismissing a batter by hitting the stumps?",
    options: ["Caught", "Run out", "Bowled", "Stumped"],
    correctIndex: 2,
    explanation: "A batter is bowled when the delivery puts down the wicket."
  }
];

export default quizBank;