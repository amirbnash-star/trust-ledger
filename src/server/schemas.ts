/* Request schemas shared by route handlers and tests. */
import { z } from 'zod';

export const QuestionInput = z.object({
  question: z.string().trim().min(10, 'Write a full question, at least 10 characters.').max(500, 'Keep the question under 500 characters.'),
  runs: z.union([z.literal(3), z.literal(5), z.literal(7)]),
}).strict();
