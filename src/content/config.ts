import { defineCollection, z } from "astro:content";

// Blog posts: add a .md or .mdx file to src/content/blog/ and it is published
// at /blog/<file-name>/. Files starting with "_" (e.g. _TEMPLATE.mdx) are ignored.
const blog = defineCollection({
	type: "content",
	schema: z.object({
		title: z.string(),
		description: z.string(),
		date: z.coerce.date(),
		updated: z.coerce.date().optional(),
		tags: z.array(z.string()).default([]),
		/** Series name, e.g. "Especialización MLOps · UTEC". Any number of series is supported. */
		series: z.string().optional(),
		/** Position inside the series (1, 2, ...). */
		seriesOrder: z.number().int().positive().optional(),
		/** Optional cover image: a public/ path ("/blog/foo.webp") or absolute URL. */
		cover: z.string().optional(),
		coverAlt: z.string().optional(),
		/** Minutes. If omitted it is estimated from the word count. */
		readingTime: z.number().positive().optional(),
		draft: z.boolean().default(false),
	}),
});

export const collections = { blog };
