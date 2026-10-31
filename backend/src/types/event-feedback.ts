import { z } from "zod";

export const feedbackRatingCategories = [
  "event_experience",
  "registration",
  "website_issue",
  "suggestion",
  "other",
] as const;
export const feedbackCategories = [...feedbackRatingCategories, "all_categories"] as const;
export const feedbackStatuses = ["new", "reviewing", "resolved"] as const;
const categoryRatingsSchema = z.object({
  event_experience: z.number().int().min(1).max(5),
  registration: z.number().int().min(1).max(5),
  website_issue: z.number().int().min(1).max(5),
  suggestion: z.number().int().min(1).max(5),
  other: z.number().int().min(1).max(5),
}).strict();
export const EventFeedbackSchema = z
  .object({
    submissionId: z.string().uuid(),
    category: z.enum(feedbackRatingCategories).optional(),
    rating: z.number().int().min(1).max(5).optional(),
    categoryRatings: categoryRatingsSchema.optional(),
    message: z.string().trim().min(10).max(3000),
    name: z.string().trim().max(100).default(""),
    email: z.string().trim().max(254).email().or(z.literal("")).default(""),
    shareIdentity: z.boolean().default(false),
  })
  .strict()
  .superRefine((input, context) => {
    if (!input.categoryRatings && (!input.category || input.rating === undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Rate every feedback category or provide one legacy category rating.",
        path: ["categoryRatings"],
      });
    }
  });
export const FeedbackFiltersSchema = z.object({
  category: z.enum(feedbackCategories).optional(),
  status: z.enum(feedbackStatuses).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  before: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export const FeedbackReviewSchema = z
  .object({
    status: z.enum(feedbackStatuses),
    internalNotes: z.string().trim().max(3000),
  })
  .strict();
export interface EventFeedbackRecord {
  id: string;
  edition_slug: string;
  submission_id: string;
  payload_hash: string;
  category: (typeof feedbackCategories)[number];
  rating: number;
  category_ratings: Partial<Record<(typeof feedbackRatingCategories)[number], number>>;
  message: string;
  name: string | null;
  email: string | null;
  user_id: string | null;
  status: (typeof feedbackStatuses)[number];
  internal_notes: string;
  created_at: string;
  updated_at: string;
}
export type FeedbackFilters = z.infer<typeof FeedbackFiltersSchema>;
