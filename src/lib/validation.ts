import { z } from "zod";
import { isSafeMediaUrl } from "./logic";

const text = (max: number) => z.string().trim().min(1).max(max);

export const questionSchema = z
  .object({
    category: text(60),
    prompt: text(300),
    correctAnswer: text(120),
    wrongAnswers: z.array(text(120)).length(3),
    explanation: z.string().trim().max(600).default(""),
    mediaUrl: z
      .string()
      .trim()
      .max(600)
      .optional()
      .nullable()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || isSafeMediaUrl(v), "must be an https:// link"),
    authorName: text(40),
  })
  .refine(
    (q) => {
      const all = [q.correctAnswer, ...q.wrongAnswers].map((s) => s.toLowerCase());
      return new Set(all).size === all.length;
    },
    { message: "All four answers must be different", path: ["wrongAnswers"] },
  );

export const questionPatchSchema = z.object({
  category: text(60).optional(),
  prompt: text(300).optional(),
  correctAnswer: text(120).optional(),
  wrongAnswers: z.array(text(120)).length(3).optional(),
  explanation: z.string().trim().max(600).optional(),
  mediaUrl: z
    .string()
    .trim()
    .max(600)
    .nullable()
    .optional()
    .refine((v) => !v || isSafeMediaUrl(v), "must be an https:// link"),
  authorName: z.string().trim().max(40).optional(),
  status: z.enum(["approved", "rejected"]).optional(),
});

export const deviceSchema = z.string().trim().min(8).max(64);
