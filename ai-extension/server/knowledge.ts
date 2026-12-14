// The text database: a directory of Markdown files listed in index.md. All file
// handling is here; the model never writes files (see forms.ts).
import { mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import path from "node:path";

export interface IndexEntry {
    path: string;
    description: string;
}

export interface KnowledgeBase {
    entries(): Promise<IndexEntry[]>;
    read(file: string): Promise<string>;
    /** Saves `text` in a new file named after `name` and lists it in index.md. */
    add(text: string, name: string, description: string): Promise<string>;
}

const INDEX = "index.md";
const HEADER = "# Index\n\nFiles in this database, oldest first.\n\n";
const ENTRY = /^- \[[^\]]*\]\(([^)]+)\) — (.*)$/;

export function slugify(name: string): string {
    return name
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/\.md\s*$/, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+/, "")
        .slice(0, 60)
        .replace(/-+$/, "");
}

const isExists = (error: unknown) => (error as NodeJS.ErrnoException).code === "EEXIST";

export function createKnowledgeBase(dir: string): KnowledgeBase {
    const root = path.resolve(dir);
    const indexPath = path.join(root, INDEX);
    // Saves run one at a time so names and index lines cannot collide.
    let queue: Promise<unknown> = Promise.resolve();

    async function ensure(): Promise<void> {
        await mkdir(root, { recursive: true });
        try {
            await writeFile(indexPath, HEADER, { flag: "wx" });
        } catch (error) {
            if (!isExists(error)) throw error;
        }
    }

    async function entries(): Promise<IndexEntry[]> {
        await ensure();
        const index = await readFile(indexPath, "utf-8");
        return index.split("\n").flatMap((line) => {
            const match = ENTRY.exec(line.trim());
            return match ? [{ path: match[1], description: match[2] }] : [];
        });
    }

    async function read(file: string): Promise<string> {
        const listed = (await entries()).some((entry) => entry.path === file);
        const full = path.resolve(root, file);
        if (!listed || !full.startsWith(root + path.sep)) {
            throw new Error(`"${file}" is not in the index`);
        }
        return readFile(full, "utf-8");
    }

    async function write(text: string, name: string, description: string): Promise<string> {
        await ensure();
        const base = slugify(name) || "note";
        let file = `${base}.md`;
        for (let n = 2; ; n++) {
            try {
                await writeFile(path.join(root, file), `${text.trim()}\n`, { flag: "wx" });
                break;
            } catch (error) {
                if (!isExists(error)) throw error;
                file = `${base}-${n}.md`;
            }
        }
        const oneLine = description.replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
        // A hand-edited index may not end in a newline.
        const newline = (await readFile(indexPath, "utf-8")).endsWith("\n") ? "" : "\n";
        await appendFile(indexPath, `${newline}- [${file}](${file}) — ${oneLine}\n`);
        return file;
    }

    function add(text: string, name: string, description: string): Promise<string> {
        const saved = queue.then(() => write(text, name, description));
        queue = saved.catch(() => {});
        return saved;
    }

    return { entries, read, add };
}
