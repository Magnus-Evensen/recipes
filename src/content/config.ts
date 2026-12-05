import { defineCollection, z } from "astro:content";

// Ingredient block: a "- item" list in one string, or an array → trimmed lines
const ingredientLines = z
  .union([z.array(z.string()), z.string()])
  .transform((value) => {
    if (typeof value === "string") {
      return value
        .split(/\r?\n/)
        .map((line) => line.trim().replace(/^-+\s*/, ""))
        .filter(Boolean);
    }
    return value;
  });

const recipes = defineCollection({
  type: "content",
  schema: z.object({
    title: z.string(),
    cuisine: z.string(),
    // Optional Norwegian headnote (italic body between title and columns)
    intro: z.string().optional(),
    // Rough "added" date — drives newest-first home sort
    date: z.coerce.date().optional(),
    foodType: z.string().optional(),
    tags: z.array(z.string()).default([]),
    servings: z.number().int().positive().optional(),
    totalTimeMinutes: z.number().int().positive().optional(),
    // Most recipes carry prep + cook instead of a single total; deriveTotalTime unifies them
    prepTimeMinutes: z.number().int().nonnegative().optional(),
    cookTimeMinutes: z.number().int().nonnegative().optional(),
    // Do-ahead soak (half the collection marinates); excluded from active time
    marinadeTimeMinutes: z.number().int().nonnegative().optional(),
    season: z.string().optional(),
    image: z.string().optional(),
    ingredients: ingredientLines.optional(),
  }),
});

// Feasts — several dishes cooked and eaten together, logged as one dinner. Each
// dish is a small recipe of its own; the body is the day's plan (numbered) plus a
// closing note. Frontend-only: the ingest pipeline reads src/content/recipes alone.
const feasts = defineCollection({
  type: "content",
  schema: z.object({
    title: z.string(),
    cuisine: z.string(),
    intro: z.string().optional(),
    // When the dinner was cooked — drives newest-first on /feasts
    date: z.coerce.date().optional(),
    season: z.string().optional(),
    tags: z.array(z.string()).default([]),
    // Guests at the table
    servings: z.number().int().positive().optional(),
    image: z.string().optional(),
    dishes: z.array(
      z.object({
        title: z.string(),
        // Starter / Main / Side / Sauce / … — groups the menu
        course: z.string().optional(),
        // Defaults to the feast's servings (a dish may feed fewer, e.g. the meat-eaters)
        servings: z.number().int().positive().optional(),
        prepTimeMinutes: z.number().int().nonnegative().optional(),
        cookTimeMinutes: z.number().int().nonnegative().optional(),
        marinadeTimeMinutes: z.number().int().nonnegative().optional(),
        ingredients: ingredientLines,
        // Numbered markdown list, same shape as a recipe body
        steps: z.string(),
        note: z.string().optional(),
      })
    ),
  }),
});

const meta = defineCollection({
  type: "data",
  // Union: cuisines.json | country-regions.json | staples.json
  schema: z.union([
    z.object({
      cuisines: z.array(
        z.object({
          slug: z.string(),
          label: z.string(),
          parent: z.string().nullable().optional(),
        })
      ),
    }),
    z.object({
      countries: z.record(
        z.object({
          name: z.string(),
          region: z.string().nullable(),
        })
      ),
    }),
    z.object({
      staples: z.array(z.string()),
    }),
  ]),
});

// Kitchen journal — one JSON file per recipe slug; written by Decap or the
// in-page annotate mode (git-gateway). Never touched by the ingest pipeline.
const journal = defineCollection({
  type: "data",
  schema: z.object({
    slug: z.string(),
    entries: z.array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        note: z.string(),
        anchor: z.object({
          type: z.enum(["top", "ingredients", "step"]),
          n: z.number().int().positive().optional(), // 1-based step number
        }),
        seed: z.number().int(),
      })
    ),
  }),
});

export const collections = {
  recipes,
  feasts,
  meta,
  journal,
};
