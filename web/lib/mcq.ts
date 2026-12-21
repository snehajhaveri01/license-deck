import { LEARNER_MCQ_IDS } from "./mcq-questions";

export const LEARNER_MCQ = [
  { id: "red-octagon", answer: 1 },
  { id: "zebra-crossing", answer: 0 },
  { id: "seat-belt", answer: 2 },
  { id: "amber-light", answer: 1 },
  { id: "emergency-vehicle", answer: 0 },
  { id: "wet-road", answer: 2 },
  { id: "mobile-phone", answer: 1 },
  { id: "blind-spot", answer: 0 },
  { id: "no-entry", answer: 2 },
  { id: "helmet", answer: 1 },
  { id: "indicator", answer: 0 },
  { id: "following-distance", answer: 2 },
  { id: "fatigue", answer: 1 },
  { id: "green-light", answer: 0 },
  { id: "reverse-safety", answer: 2 },
] as const;

if (LEARNER_MCQ.length !== LEARNER_MCQ_IDS.length) throw new Error("Learner MCQ answer key mismatch");

export function scoreLearnerMcq(answers: number[]): number | null {
  if (answers.length !== LEARNER_MCQ.length || answers.some((answer) => !Number.isInteger(answer) || answer < 0 || answer > 2)) return null;
  return answers.reduce((score, answer, index) => score + (answer === LEARNER_MCQ[index].answer ? 1 : 0), 0);
}
