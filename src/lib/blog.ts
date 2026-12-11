import { getCollection, type CollectionEntry } from "astro:content";

export type BlogPost = CollectionEntry<"blog">;

/** Published posts, newest first. Drafts are visible only in `astro dev`. */
export async function getPosts(): Promise<BlogPost[]> {
	const posts = await getCollection("blog", ({ data }) => import.meta.env.DEV || !data.draft);
	return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

/** Reading time in minutes: frontmatter wins; otherwise ~200 words/min over prose. */
export function readingTime(post: BlogPost): number {
	if (post.data.readingTime) return post.data.readingTime;
	const text = post.body
		.replace(/```[\s\S]*?```/g, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/^import .*$/gm, " ");
	const words = text.split(/\s+/).filter(Boolean).length;
	return Math.max(1, Math.round(words / 200));
}

export function formatDate(date: Date): string {
	return new Intl.DateTimeFormat("es-PE", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "UTC",
	}).format(date);
}

export function isoDate(date: Date): string {
	return date.toISOString().slice(0, 10);
}

export function blogUrl(slug?: string): string {
	return import.meta.env.BASE_URL + "blog/" + (slug ? `${slug}/` : "");
}
