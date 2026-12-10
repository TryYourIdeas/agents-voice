import { Readability } from "@mozilla/readability";
import TurndownService from "turndown";
import { gfm } from "turndown-plugin-gfm";
import { zipSync, strToU8 } from "fflate";

export interface PageSnapshot {
    html: string;
    url: string;
    title: string;
}

export interface PageArchive {
    filename: string;
    data: Uint8Array;
    failedImages: number;
}

const IMAGE_TIMEOUT_MS = 15_000;
const PARALLEL_DOWNLOADS = 6;

const EXTENSIONS: Record<string, string> = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "image/avif": "avif",
    "image/bmp": "bmp",
    "image/x-icon": "ico",
    "image/vnd.microsoft.icon": "ico",
};

/** Lowercase, filesystem- and Markdown-safe name; keeps non-Latin letters. */
function slugify(text: string, fallback: string): string {
    const slug = text
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
        .slice(0, 80)
        .replace(/^-+|-+$/g, "");
    return slug || fallback;
}

function resolve(value: string, base: string): string {
    try {
        return new URL(value, base).href;
    } catch {
        return value;
    }
}

/** Parses the page and makes every link and image URL absolute. */
function parsePage({ html, url }: PageSnapshot): Document {
    const doc = new DOMParser().parseFromString(html, "text/html");
    // A DOMParser document would otherwise resolve against the extension's own origin.
    const base = resolve(doc.querySelector("base[href]")?.getAttribute("href") ?? "", url);
    doc.querySelectorAll("base").forEach((el) => el.remove());
    const baseElement = doc.createElement("base");
    baseElement.href = base;
    doc.head.prepend(baseElement);

    for (const img of doc.querySelectorAll("img")) {
        const src = img.getAttribute("src");
        const lazy = img.getAttribute("data-src");
        // Lazy loaders leave `src` empty or set to a data: placeholder.
        const actual = lazy && (!src || src.startsWith("data:")) ? lazy : src;
        if (actual) img.setAttribute("src", resolve(actual, base));
        img.removeAttribute("srcset");
    }
    for (const link of doc.querySelectorAll("a[href]")) {
        link.setAttribute("href", resolve(link.getAttribute("href")!, base));
    }
    return doc;
}

/** The article's main content, or the whole body when no article is found. */
function mainContent(doc: Document): Element {
    const article = new Readability<Element>(doc.cloneNode(true) as Document, {
        serializer: (node) => node as Element,
    }).parse();
    if (article?.content?.textContent?.trim()) return article.content;

    doc.body.querySelectorAll("script, style, noscript, template").forEach((el) => el.remove());
    return doc.body;
}

async function downloadImage(url: string, fetchImage: typeof fetch) {
    try {
        const response = await fetchImage(url, {
            credentials: "include",
            signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
        });
        const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        if (!response.ok || !type.startsWith("image/")) {
            throw new Error(`HTTP ${response.status}, content-type "${type}"`);
        }
        return { bytes: new Uint8Array(await response.arrayBuffer()), extension: EXTENSIONS[type] ?? "img" };
    } catch (error) {
        console.warn("[ai-extension] could not download image:", url.slice(0, 200), error);
        return undefined;
    }
}

function imageName(url: string): string {
    if (!/^https?:/.test(url)) return "image";
    let name = new URL(url).pathname.split("/").pop() ?? "";
    try {
        name = decodeURIComponent(name);
    } catch {
        // Malformed escapes: slugify the raw name instead.
    }
    return slugify(name.replace(/\.[a-z0-9]+$/i, ""), "image");
}

/** Downloads each distinct image once and points the content at the local copy. */
async function localizeImages(content: Element, fetchImage: typeof fetch) {
    const images = [...content.querySelectorAll("img[src]")];
    const urls = [...new Set(images.map((img) => img.getAttribute("src")!))];
    const files: Record<string, Uint8Array> = {};
    const paths = new Map<string, string>();
    let failedImages = 0;

    for (let start = 0; start < urls.length; start += PARALLEL_DOWNLOADS) {
        const batch = urls.slice(start, start + PARALLEL_DOWNLOADS);
        const downloads = await Promise.all(batch.map((url) => downloadImage(url, fetchImage)));
        downloads.forEach((download, i) => {
            if (!download) {
                failedImages++;
                return;
            }
            const number = String(paths.size + 1).padStart(2, "0");
            const path = `images/${number}-${imageName(batch[i])}.${download.extension}`;
            paths.set(batch[i], path);
            files[path] = download.bytes;
        });
    }

    for (const img of images) {
        const path = paths.get(img.getAttribute("src")!);
        if (path) img.setAttribute("src", path);
    }
    return { files, failedImages };
}

function toMarkdown(content: Element): string {
    const turndown = new TurndownService({
        headingStyle: "atx",
        codeBlockStyle: "fenced",
        bulletListMarker: "-",
    });
    turndown.use(gfm);
    turndown.remove(["script", "style", "noscript"]);
    return turndown.turndown(content as HTMLElement);
}

/** Zips the page's main content as Markdown together with the images it references. */
export async function buildPageArchive(page: PageSnapshot, fetchImage: typeof fetch = fetch): Promise<PageArchive> {
    const content = mainContent(parsePage(page));
    const { files, failedImages } = await localizeImages(content, fetchImage);

    const title = page.title.trim() || page.url;
    const slug = slugify(page.title, "page");
    const markdown = `# ${title}\n\nSource: <${page.url}>\n\n${toMarkdown(content)}\n`;

    return {
        filename: `${slug}.zip`,
        data: zipSync({ [`${slug}.md`]: strToU8(markdown), ...files }),
        failedImages,
    };
}
